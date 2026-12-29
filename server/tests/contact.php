<?php
declare(strict_types=1);

namespace Tourenjournal;

require dirname(__DIR__, 2) . '/dist/api/contact.php';

function check(bool $valid, string $test): void
{
    if (!$valid) {
        throw new \RuntimeException("Failed: $test");
    }
}

$form = ['name'=>'Käthe Weiß', 'email'=>'kaethe@example.org', 'subject'=>'Grüße aus Tirol',
    'message'=>"Wie lang war die Tour?\r\nDanke!", 'website'=>''];
$data = validate($form);
check($data !== null && $data['message'] === "Wie lang war die Tour?\nDanke!", 'UTF-8 form');
foreach (['email'=>['invalid', "a@example.org\r\nCc: b@example.org", ['x']],
    'subject'=>["Betreff\r\n",str_repeat('x',161)], 'website'=>['test', ['x']],
    'name'=>[' ',str_repeat('ü',121)], 'message'=>['',str_repeat('a',1801)]] as $key=>$values) {
    foreach ($values as $bad) {
        check(validate([$key=>$bad]+$form) === null, 'invalid ' . $key);
    }
}
$mail = makeMail($data + ['to'=>'someone@example.org'], 'local-test-only');
check($mail->Mailer === 'smtp' && $mail->SMTPAuth && $mail->SMTPSecure === 'tls' && $mail->Port === 587, 'STARTTLS');
check($mail->Username === 'info@mk-newmedia.at' && $mail->From === $mail->Username, 'sender');
check(array_column($mail->getToAddresses(),0) === ['mk@matthias-kuhn.at'], 'recipient');
check(array_column($mail->getReplyToAddresses(),0) === [$data['email']], 'visitor Reply-To');
check($mail->preSend() && str_contains($mail->getSentMIMEMessage(),'Reply-To:'), 'MIME without network');
$file = tempnam(sys_get_temp_dir(), 'journal-');
try {
    $tick = fn($time) => reserveSlot($file, '192.0.2.1', 'test-key', 100000+$time);
    check(!$tick(0) && !$tick(1) && !$tick(2) && $tick(3) === 897, 'short window');
    check(!reserveSlot($file,'192.0.2.2','test-key',100004), 'independent clients');
    for ($i=1; $i<=7; ++$i) {
        check(!$tick(900*$i), 'window expiry');
    }
    check($tick(8000) === 78400,'daily window');
    check(!str_contains(file_get_contents($file),'192.0.2.'), 'no plain IPs');
    check(!$tick(100000) && count(json_decode(file_get_contents($file),true)) === 1,'cleanup');
} finally {
    unlink($file);
}
echo "Contact validation, mail headers and rate limits passed.\n";

$goodToken = 'test-token';
check(turnstileToken(['cf-turnstile-response' => $goodToken]) === $goodToken, 'Turnstile token');
foreach ([null, '', [], str_repeat('x', 2049)] as $bad) {
    check(turnstileToken(['cf-turnstile-response' => $bad]) === null, 'invalid Turnstile token');
}
$success = ['success' => true, 'hostname' => 'matthias-kuhn.at', 'action' => 'contact'];
check(verifyTurnstile($goodToken, 'test-secret', function ($body) use ($goodToken, $success) {
    parse_str($body, $fields);
    check($fields === ['secret' => 'test-secret', 'response' => $goodToken], 'Siteverify request');
    return json_encode($success);
}), 'accepted Siteverify response');
foreach ([
    ['success' => false, 'error-codes' => ['timeout-or-duplicate']],
    ['success' => true, 'hostname' => 'other.example', 'action' => 'contact'],
    ['success' => true, 'hostname' => 'matthias-kuhn.at', 'action' => 'wrong'],
    ['success' => true],
] as $response) {
    check(!verifyTurnstile($goodToken, 'test-secret', fn($body) => json_encode($response)), 'rejected Siteverify response');
}
foreach (['invalid JSON', '{"success":false,"error-codes":["invalid-input-secret"]}'] as $response) {
    try {
        verifyTurnstile($goodToken, 'test-secret', fn($body) => $response);
        throw new \LogicException('Expected verification failure');
    } catch (\RuntimeException|\JsonException $e) {
        // Fail closed on service, config or decoding failures.
    }
}
echo "Turnstile server validation passed without network or email.\n";
