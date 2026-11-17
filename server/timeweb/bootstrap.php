<?php
declare(strict_types=1);

use Energomash\EmailDelivery;
use Energomash\LeadService;
use Energomash\RequestError;

ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

try {
    require_once __DIR__ . '/LeadService.php';
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        header('Allow: POST');
        throw new RequestError(405, 'method');
    }
    if (!is_file(__DIR__ . '/config.php') || !is_file(__DIR__ . '/vendor/autoload.php')) {
        throw new RequestError(503, 'mail_not_configured');
    }
    $config = require __DIR__ . '/config.php';
    require_once __DIR__ . '/vendor/autoload.php';
    if (strtolower($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site'
        || (isset($_SERVER['HTTP_ORIGIN']) && !in_array($_SERVER['HTTP_ORIGIN'], $config['allowed_origins'] ?? [], true))) {
        throw new RequestError(403, 'origin');
    }
    if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') {
        throw new RequestError(415, 'content_type');
    }
    $raw = file_get_contents('php://input', false, null, 0, 65537);
    if ($raw === false || strlen($raw) > 65536) {
        throw new RequestError(413, 'body_size');
    }
    try {
        $body = json_decode($raw, false, 64, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        throw new RequestError(400, 'json');
    }
    if (!$body instanceof stdClass) {
        throw new RequestError(422, 'fields');
    }
    $fields = LeadService::validate((array) $body);
    $storage = $config['storage_dir'] ?? __DIR__ . '/storage';
    if (!is_dir($storage) && !mkdir($storage, 0700, true) && !is_dir($storage)) {
        throw new RuntimeException('storage_unavailable');
    }
    $publicRoot = realpath(dirname(__DIR__) . '/public_html');
    $actualStorage = realpath($storage);
    if (!$publicRoot || !$actualStorage
        || str_starts_with(strtolower(str_replace('\\', '/', $actualStorage)) . '/', strtolower(str_replace('\\', '/', $publicRoot)) . '/')) {
        throw new RequestError(503, 'storage_configuration');
    }
    $service = new LeadService($actualStorage, [new EmailDelivery($config)]);
    $service->rateLimit($_SERVER['REMOTE_ADDR'] ?? 'unknown', max(1, min(100, (int) ($config['rate_limit'] ?? 10))));
    $id = $service->accept($fields, $_SERVER['HTTP_X_REQUEST_ID'] ?? LeadService::uuid());
    http_response_code(201);
    echo json_encode(['accepted' => true, 'id' => $id], JSON_THROW_ON_ERROR);
} catch (RequestError $error) {
    http_response_code($error->status);
    if ($error->status === 429) {
        header('Retry-After: 60');
    }
    echo json_encode(['error' => $error->getMessage()]);
} catch (Throwable) {
    http_response_code(500);
    echo json_encode(['error' => 'server']);
}
