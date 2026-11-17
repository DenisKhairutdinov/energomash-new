<?php
declare(strict_types=1);

// Copy to config.php OUTSIDE public_html. Never put mailbox passwords in Git.
return [
    'allowed_origins' => ['https://bik55.ru', 'https://www.bik55.ru'],
    'storage_dir' => __DIR__ . '/storage',
    'recipient' => '1@bik55.ru',
    'sender_name' => 'Энергомаш — заявки с сайта',
    'smtp' => [
        'host' => 'smtp.timeweb.ru',
        'port' => 465,
        'security' => 'ssl',
        // An existing mailbox on your domain. Sender must match the login.
        'username' => '',
        'password' => '',
        'timeout' => 8,
    ],
];
