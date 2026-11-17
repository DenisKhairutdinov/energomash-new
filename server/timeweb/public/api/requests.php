<?php
declare(strict_types=1);

$bootstrap = dirname(__DIR__, 2) . '/energomash-private/bootstrap.php';
if (!is_file($bootstrap)) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode(['error' => 'mail_not_configured']);
    exit;
}
require $bootstrap;
