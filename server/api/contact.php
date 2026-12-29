<?php
declare(strict_types=1);

namespace Tourenjournal;

use PHPMailer\PHPMailer\PHPMailer;
use RuntimeException;
use Throwable;

const SENDER = 'info@mk-newmedia.at';
const RECIPIENT = 'mk@matthias-kuhn.at';

function validate(array $fields): ?array
{
    if (($fields['website'] ?? '') !== '') {
        return null;
    }
    $data = [];
    foreach (['name' => 120, 'email' => 254, 'subject' => 160, 'message' => 1800] as $key => $limit) {
        $raw = $fields[$key] ?? '';
        if (!is_string($raw) || preg_match('//u', $raw) !== 1 || str_contains($raw, "\0")) {
            return null;
        }
        if ($key !== 'message' && preg_match('/[\x00-\x1F\x7F]/', $raw)) {
            return null;
        }
        $value = trim(str_replace(["\r\n", "\r"], "\n", $raw));
        $length = function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : preg_match_all('/./us', $value);
        if ($length > $limit || ($key !== 'subject' && $value === '')) {
            return null;
        }
        $data[$key] = $value;
    }
    return filter_var($data['email'], FILTER_VALIDATE_EMAIL) ? $data : null;
}

// A client-side widget is never sufficient. Inspect the signed Siteverify
// result before any mail is constructed or sent. Do not log tokens or secrets.
function turnstileToken(array $fields): ?string
{
    $token = $fields['cf-turnstile-response'] ?? null;
    return is_string($token) && $token !== '' && strlen($token) <= 2048 ? $token : null;
}

function validTurnstileResponse(array $result): bool
{
    return ($result['success'] ?? false) === true
        && in_array($result['hostname'] ?? null, ['matthias-kuhn.at', 'www.matthias-kuhn.at'], true)
        && ($result['action'] ?? null) === 'contact';
}

function verifyTurnstile(string $token, string $secret, ?callable $request = null): bool
{
    $request ??= static function (string $body): string {
        $context = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Content-Type: application/x-www-form-urlencoded\r\nAccept: application/json\r\n",
                'content' => $body,
                'timeout' => 8,
                'follow_location' => 0,
            ],
            'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
        ]);
        $response = @file_get_contents('https://challenges.cloudflare.com/turnstile/v0/siteverify',
            false, $context, 0, 16384);
        if ($response === false) {
            throw new RuntimeException('Turnstile service unavailable');
        }
        return $response;
    };
    // The optional visitor IP is deliberately not transmitted by the server.
    $result = json_decode($request(http_build_query(['secret' => $secret, 'response' => $token])),
        true, 16, JSON_THROW_ON_ERROR);
    if (!is_array($result) || !is_bool($result['success'] ?? null)) {
        throw new RuntimeException('Invalid Turnstile response');
    }
    if (array_intersect(['internal-error', 'missing-input-secret', 'invalid-input-secret'],
        is_array($result['error-codes'] ?? null) ? $result['error-codes'] : [])) {
        throw new RuntimeException('Turnstile service unavailable or misconfigured');
    }
    return validTurnstileResponse($result);
}

// Keep only pseudonymous counters. One lock covers cleanup and both windows.
function reserveSlot(string $path, string $address, string $key, int $now): int
{
    $id = hash_hmac('sha256', $address, $key);
    $file = fopen($path, 'c+');
    if (!$file) {
        throw new RuntimeException('Counter storage unavailable');
    }
    try {
        if (!flock($file, LOCK_EX)) {
            throw new RuntimeException('Counter lock unavailable');
        }
        $raw = stream_get_contents($file);
        $entries = $raw === '' ? [] : json_decode($raw, true, 8, JSON_THROW_ON_ERROR);
        foreach ($entries as $hash => $times) {
            $entries[$hash] = array_values(array_filter($times, fn ($t) => $t > $now - 86400));
            if (!$entries[$hash]) {
                unset($entries[$hash]);
            }
        }
        $day = $entries[$id] ?? [];
        $recent = array_values(array_filter($day, fn ($t) => $t > $now - 900));
        $wait = max(0, count($recent) >= 3 ? $recent[0] + 900 - $now : 0,
            count($day) >= 10 ? $day[0] + 86400 - $now : 0);
        if (!$wait) {
            $entries[$id][] = $now;
        }
        $encoded = json_encode($entries, JSON_THROW_ON_ERROR);
        if (!rewind($file) || !ftruncate($file, 0) || fwrite($file, $encoded) !== strlen($encoded) || !fflush($file)) {
            throw new RuntimeException('Counter write failed');
        }
        return $wait;
    } finally {
        fclose($file);
    }
}

function makeMail(array $data, string $password): PHPMailer
{
    foreach (['Exception', 'PHPMailer', 'SMTP'] as $name) {
        require_once __DIR__ . '/mail/' . $name . '.php';
    }
    $mail = new PHPMailer(true);
    $mail->isSMTP();
    $mail->Host = 'smtp.ionos.de';
    $mail->Port = 587;
    $mail->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
    $mail->SMTPAuth = true;
    $mail->Timeout = 12;
    $mail->Username = SENDER;
    $mail->Password = $password;
    $mail->CharSet = 'UTF-8';
    $mail->setFrom(SENDER, 'Matthias Kuhn – Tourenjournal');
    $mail->addAddress(RECIPIENT);
    $mail->addReplyTo($data['email'], $data['name']);
    $mail->Subject = '[matthias-kuhn.at] ' . ($data['subject'] !== '' ? $data['subject'] : 'Kontaktformular');
    $mail->Body = "Von: {$data['name']} <{$data['email']}>\n\n{$data['message']}";
    return $mail;
}

function respond(int $status, string $message): never
{
    http_response_code($status);
    header('Cache-Control: no-store');
    header('X-Robots-Tag: noindex');
    header('X-Content-Type-Options: nosniff');
    if (str_contains($_SERVER['HTTP_ACCEPT'] ?? '', 'application/json')) {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['ok' => $status === 200, 'message' => $message], JSON_UNESCAPED_UNICODE);
    } else {
        header('Content-Type: text/html; charset=utf-8');
        echo '<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
            . '<title>Kontakt – Matthias Kuhn</title><main style="font:1.1rem/1.6 system-ui;max-width:36rem;margin:10vh auto;padding:1rem">'
            . '<h1>Kontakt</h1><p>' . htmlspecialchars($message, ENT_QUOTES, 'UTF-8') . '</p>'
            . '<p><a href="/kontakt/">Zurück zum Kontaktformular</a></p></main></html>';
    }
    exit;
}

function handleRequest(): never
{
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        header('Allow: POST');
        respond(405, 'Bitte nutze das Kontaktformular.');
    }
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $local = PHP_SAPI === 'cli-server' && $origin === 'http://' . ($_SERVER['HTTP_HOST'] ?? '');
    if (!in_array($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin', ['same-origin', 'none'], true)
        || ($origin !== '' && $origin !== 'https://matthias-kuhn.at' && !$local)) {
        respond(403, 'Bitte öffne das Formular direkt auf matthias-kuhn.at.');
    }
    $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
    if (!in_array($type, ['application/x-www-form-urlencoded', 'multipart/form-data'], true)) {
        respond(415, 'Bitte verwende das Kontaktformular auf der Website.');
    }
    if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 32768) {
        respond(413, 'Bitte kürze deine Nachricht.');
    }
    $token = turnstileToken($_POST);
    if ($token === null) {
        respond(422, 'Bitte schließe die Sicherheitsprüfung ab.');
    }
    $data = validate($_POST);
    if (!$data) {
        respond(422, 'Bitte prüfe deinen Namen, die E-Mail-Adresse, den Betreff und deine Nachricht.');
    }
    try {
        $private = dirname(__DIR__, 2) . '/.matthias-kuhn-private';
        $config = require $private . '/contact.php';
        if (!is_string($config['password'] ?? null) || $config['password'] === ''
            || !is_string($config['turnstileSecret'] ?? null) || $config['turnstileSecret'] === ''
            || strlen($config['rateKey'] ?? '') < 32) {
            throw new RuntimeException('Missing contact configuration');
        }
        $wait = reserveSlot($private . '/requests.json', $_SERVER['REMOTE_ADDR'] ?? 'unknown', $config['rateKey'], time());
        if ($wait) {
            header('Retry-After: ' . $wait);
            respond(429, 'Zu viele Anfragen. Bitte versuche es später erneut oder schreib mir direkt per E-Mail.');
        }
        if (!verifyTurnstile($token, $config['turnstileSecret'])) {
            respond(422, 'Die Sicherheitsprüfung ist fehlgeschlagen oder abgelaufen. Bitte versuche es erneut.');
        }
        if (!makeMail($data, $config['password'])->send()) {
            throw new RuntimeException('SMTP delivery failed');
        }
    } catch (Throwable $e) {
        error_log('tourenjournal_contact_failed: ' . $e::class);
        respond(503, 'Der Versand ist gerade nicht möglich. Bitte versuche es später erneut oder schreib mir direkt per E-Mail.');
    }
    respond(200, 'Danke! Deine Nachricht wurde versendet.');
}

if (PHP_SAPI !== 'cli') {
    ini_set('display_errors', '0');
    umask(0077);
    handleRequest();
}
