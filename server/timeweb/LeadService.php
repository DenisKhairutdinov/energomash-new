<?php
declare(strict_types=1);

namespace Energomash;

use PHPMailer\PHPMailer\PHPMailer;
use RuntimeException;

final class RequestError extends RuntimeException
{
    public function __construct(public readonly int $status, string $code)
    {
        parent::__construct($code);
    }
}

// A CRM adapter can implement the same contract without changing the forms or lead schema.
interface Delivery
{
    public function channel(): string;
    public function send(array $lead): void;
}

final class EmailDelivery implements Delivery
{
    public function __construct(private readonly array $config) {}

    public function channel(): string { return 'email'; }

    public function send(array $lead): void
    {
        $smtp = $this->config['smtp'] ?? [];
        $sender = $smtp['username'] ?? '';
        $recipient = $this->config['recipient'] ?? '';
        if (!filter_var($sender, FILTER_VALIDATE_EMAIL)
            || !filter_var($recipient, FILTER_VALIDATE_EMAIL)
            || empty($smtp['password'])) {
            throw new RequestError(503, 'mail_not_configured');
        }
        $security = $smtp['security'] ?? 'ssl';
        if (!in_array($security, ['ssl', 'tls'], true)
            && !($security === 'none' && in_array($smtp['host'] ?? '', ['127.0.0.1', '::1'], true))) {
            throw new RequestError(503, 'mail_not_configured');
        }
        $mail = new PHPMailer(true);
        $mail->isSMTP();
        $mail->Host = $smtp['host'] ?? 'smtp.timeweb.ru';
        $mail->Port = (int) ($smtp['port'] ?? 465);
        $mail->SMTPSecure = $security === 'none' ? '' : $security;
        $mail->SMTPAutoTLS = $security !== 'none';
        $mail->SMTPAuth = true;
        $mail->Username = $sender;
        $mail->Password = $smtp['password'];
        $mail->Timeout = max(1, min(8, (int) ($smtp['timeout'] ?? 8)));
        $mail->getSMTPInstance()->Timelimit = $mail->Timeout;
        $mail->CharSet = 'UTF-8';
        $mail->Encoding = 'base64';
        $mail->setFrom($sender, $this->config['sender_name'] ?? 'Энергомаш');
        $mail->addAddress($recipient);
        $mail->Subject = 'Заявка с сайта «Энергомаш» — ' . substr($lead['id'], 0, 8);
        $labels = [
            'kind' => 'Тип заявки', 'name' => 'Имя', 'phone' => 'Телефон',
            'model' => 'Модель', 'configuration' => 'Комплектация', 'comment' => 'Комментарий',
            'type' => 'Тип техники', 'cargo' => 'Грузы', 'position' => 'Вакансия',
            'age' => 'Возраст', 'city' => 'Город', 'messenger' => 'Мессенджер',
            'experience' => 'Опыт', 'page' => 'Страница',
        ];
        $lines = ['Номер заявки: ' . $lead['id'], 'Дата (UTC): ' . $lead['createdAt'], ''];
        foreach ($labels as $key => $label) {
            if (($lead['fields'][$key] ?? '') !== '') {
                $lines[] = $label . ': ' . $lead['fields'][$key];
            }
        }
        $lines[] = '';
        $lines[] = 'Согласие на обработку данных: получено';
        $mail->Body = implode("\r\n", $lines);
        $mail->isHTML(false);
        if (!$mail->send()) {
            throw new RequestError(502, 'delivery_failed');
        }
    }
}

final class LeadService
{
    private const LIMITS = [
        'kind' => 50, 'name' => 100, 'phone' => 40, 'comment' => 4000,
        'model' => 200, 'configuration' => 10000, 'type' => 100, 'cargo' => 500,
        'position' => 200, 'experience' => 2000, 'age' => 10, 'city' => 200,
        'messenger' => 30, 'page' => 500,
    ];

    /** @param Delivery[] $deliveries */
    public function __construct(private readonly string $storage, private readonly array $deliveries)
    {
        if (!is_dir($storage) && !mkdir($storage, 0700, true) && !is_dir($storage)) {
            throw new RuntimeException('storage_unavailable');
        }
    }

    public static function validate(array $body): array
    {
        if (($body['consent'] ?? null) !== 'on' || !is_string($body['phone'] ?? null)) {
            throw new RequestError(422, 'phone_or_consent');
        }
        $phone = preg_replace('/\D/', '', $body['phone']);
        if (strlen($phone) < 10 || strlen($phone) > 15) {
            throw new RequestError(422, 'phone_or_consent');
        }
        $fields = [];
        foreach (self::LIMITS as $key => $limit) {
            if (!array_key_exists($key, $body)) {
                continue;
            }
            $value = $body[$key];
            if ($key === 'cargo' && is_array($value)) {
                foreach ($value as $cargo) {
                    if (!is_string($cargo)) {
                        throw new RequestError(422, 'fields');
                    }
                }
                $value = implode(', ', $value);
            }
            if (!is_string($value) || preg_match('//u', $value) !== 1
                || preg_match_all('/./us', $value) > $limit || str_contains($value, "\0")) {
                throw new RequestError(422, 'fields');
            }
            $fields[$key] = trim($value);
        }
        if (($fields['kind'] ?? '') === 'vacancy'
            && (empty($fields['name']) || empty($fields['city'])
                || !in_array($fields['messenger'] ?? '', ['Telegram', 'WhatsApp', 'Max'], true)
                || !preg_match('/^\d{2}$/', $fields['age'] ?? '')
                || (int) $fields['age'] < 16 || (int) $fields['age'] > 80)) {
            throw new RequestError(422, 'vacancy_fields');
        }
        // Canonical key order makes retries independent of JSON field ordering.
        ksort($fields);
        return $fields;
    }

    public function rateLimit(string $address, int $maximum): void
    {
        $file = $this->storage . '/rate-' . hash('sha256', $address) . '.json';
        $handle = fopen($file, 'c+');
        if (!$handle || !flock($handle, LOCK_EX)) {
            throw new RuntimeException('rate_limit_unavailable');
        }
        try {
            $state = json_decode(stream_get_contents($handle), true) ?? [];
            $state = ($state['until'] ?? 0) > time() ? $state : ['count' => 0, 'until' => time() + 60];
            if (++$state['count'] > $maximum) {
                throw new RequestError(429, 'rate_limit');
            }
            self::write($handle, $state);
        } finally {
            flock($handle, LOCK_UN);
            fclose($handle);
        }
    }

    public function accept(array $fields, string $id): string
    {
        if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/', $id)) {
            throw new RequestError(422, 'request_id');
        }
        $file = $this->storage . '/lead-' . $id . '.json';
        $handle = fopen($file, 'c+');
        if (!$handle || !flock($handle, LOCK_EX)) {
            throw new RuntimeException('storage_unavailable');
        }
        chmod($file, 0600);
        try {
            $raw = stream_get_contents($handle);
            $lead = $raw === '' ? null : json_decode($raw, true, 64, JSON_THROW_ON_ERROR);
            if ($lead && $lead['fields'] !== $fields) {
                throw new RequestError(409, 'request_id_conflict');
            }
            $lead ??= [
                'schemaVersion' => 1, 'id' => $id, 'createdAt' => gmdate('c'),
                'consent' => true, 'fields' => $fields,
                'delivery' => [],
            ];
            if (!$this->deliveries) { throw new RequestError(503, 'delivery_not_configured'); }
            foreach ($this->deliveries as $delivery) {
                $channel = $delivery->channel();
                $lead['delivery'][$channel] ??= ['status' => 'pending', 'attempts' => 0];
                if ($lead['delivery'][$channel]['status'] === 'sent') { continue; }
                $lead['delivery'][$channel]['attempts']++;
                $lead['delivery'][$channel]['lastAttemptAt'] = gmdate('c');
                self::write($handle, $lead);
                try {
                    $delivery->send($lead);
                } catch (\Throwable $error) {
                    $lead['delivery'][$channel]['status'] = 'failed';
                    self::write($handle, $lead);
                    if ($error instanceof RequestError) { throw $error; }
                    throw new RequestError(502, 'delivery_failed');
                }
                $lead['delivery'][$channel]['status'] = 'sent';
                $lead['delivery'][$channel]['sentAt'] = gmdate('c');
                self::write($handle, $lead);
            }
            return $id;
        } finally {
            flock($handle, LOCK_UN);
            fclose($handle);
        }
    }

    private static function write($handle, array $data): void
    {
        $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        rewind($handle);
        if (!ftruncate($handle, 0) || fwrite($handle, $json) !== strlen($json) || !fflush($handle)) {
            throw new RuntimeException('storage_unavailable');
        }
    }

    public static function uuid(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }
}
