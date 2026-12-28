import { copyFileSync, existsSync, mkdirSync } from 'node:fs';

const source = 'server/api/vendor/phpmailer/phpmailer';
mkdirSync('dist/api', {recursive:true});
copyFileSync('server/api/contact.php','dist/api/contact.php');
// The static development build remains usable without local PHP/Composer.
// Only ship the SMTP library itself, never a configuration or Composer utilities.
if (existsSync(source + '/src/PHPMailer.php')) {
  mkdirSync('dist/api/mail', {recursive:true});
  for (const file of ['src/Exception.php','src/PHPMailer.php','src/SMTP.php','LICENSE']) {
    copyFileSync(source + '/' + file, 'dist/api/mail/' + file.split('/').pop());
  }
} else if (process.env.REQUIRE_SMTP === '1') {
  throw Error('PHPMailer fehlt. Zuerst composer --working-dir=server install --no-dev ausführen.');
} else {
  console.warn('Statische Vorschau ohne PHPMailer. Der direkte Versand ist deaktiviert.');
}
