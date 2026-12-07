<?php
// Sauvegarde Pilot Pro (PP) vers O2switch.
// Usage : php backup.php daily|weekly|monthly
// Configuration : config.ini (SUPABASE_URL, SUPABASE_SERVICE_KEY, BACKUP_DIR), à côté de ce script.
//
// Corrections par rapport à la version précédente :
// - la liste des tables est lue dans l'API elle-même (toutes les tables exposées),
//   et non plus dans une liste figée de 96 tables ;
// - une table en erreur ne produit plus de fichier vide : le fichier est supprimé,
//   l'erreur est comptée et le run se termine en échec (code 1) ;
// - si la liste des tables est introuvable, le run échoue au lieu de sauvegarder partiellement.
set_time_limit(0);
ini_set('display_errors', '1'); error_reporting(E_ALL);

$mode = $argv[1] ?? '';
if (!in_array($mode, ['daily', 'weekly', 'monthly'], true)) {
    fwrite(STDERR, "usage: php backup.php daily|weekly|monthly\n");
    exit(2);
}

$cfg = parse_ini_file(__DIR__ . '/config.ini');
if (!$cfg || empty($cfg['SUPABASE_URL']) || empty($cfg['SUPABASE_SERVICE_KEY']) || empty($cfg['BACKUP_DIR'])) {
    fwrite(STDERR, "config.ini incomplet\n");
    exit(2);
}
$base = rtrim($cfg['SUPABASE_URL'], '/');
$key = $cfg['SUPABASE_SERVICE_KEY'];
$root = rtrim($cfg['BACKUP_DIR'], '/');
$stamp = date('Ymd-His');
$dir = "$root/$mode/$stamp";
@mkdir($dir, 0700, true);
$errors = 0;

// Tables reprises en mode daily (données essentielles, sauvegarde quotidienne).
$DAILY = [
    'pilot_ca_entries', 'pilot_hours', 'pilot_historic_hours', 'pilot_goals', 'pilot_settings',
    'pilot_tjm_settings', 'pilot_fixed_charges', 'charges_one_off', 'charges_recurring',
    'charges_variable_rates', 'charge_categories', 'pilot_charge_categories',
    'clients', 'contacts', 'contact_sites', 'sites', 'site_aliases', 'client_merge_log',
    'favorite_clients', 'interventions', 'intervention_tasks', 'intervention_report_history',
    'intervention_photos', 'recommendations', 'client_messages', 'client_premium',
    'client_premium_documents', 'client_photo_albums', 'share_access_log',
    'subcontractors', 'subcontractor_missions', 'subcontractor_mission_photos', 'sst_lists',
    'sst_availability_calendar', 'sst_audit_log', 'pilot_sst_label_map', 'calendar_participants',
    'planning_notes', 'profiles', 'user_roles', 'admin_audit_log',
];

function logmsg(string $m): void
{
    global $root, $mode;
    $line = date('c') . " [$mode] $m\n";
    file_put_contents("$root/backup.log", $line, FILE_APPEND);
    echo $line;
}

function api(string $method, string $url, string $key, ?array $body = null, array $headers = []): array
{
    $ch = curl_init($url);
    $h = array_merge(["apikey: $key", 'Content-Type: application/json'], $headers);
    $opts = [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 600, CURLOPT_HTTPHEADER => $h,
             CURLOPT_CUSTOMREQUEST => $method];
    if ($body !== null) {
        $opts[CURLOPT_POSTFIELDS] = json_encode($body);
    }
    curl_setopt_array($ch, $opts);
    $resp = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return [$code, $resp];
}

// Liste des tables exposées par l'API REST (document OpenAPI de PostgREST, à la racine /rest/v1/).
function table_names(string $base, string $key): array
{
    [$code, $resp] = api('GET', "$base/rest/v1/", $key);
    $spec = $code === 200 ? json_decode($resp, true) : null;
    if (!is_array($spec) || empty($spec['paths']) || !is_array($spec['paths'])) {
        return [];
    }
    $names = [];
    foreach (array_keys($spec['paths']) as $p) {
        if (preg_match('#^/([a-z_][a-z0-9_]*)$#', $p, $m)) {
            $names[] = $m[1];
        }
    }
    return array_values(array_unique($names));
}

$exposees = table_names($base, $key);
if (count($exposees) === 0) {
    logmsg("ERREUR : liste des tables introuvable dans l'API ; aucune table sauvegardée");
    exit(1);
}
$tables = $mode === 'daily' ? array_values(array_intersect($DAILY, $exposees)) : $exposees;
logmsg("tables à sauvegarder : " . count($tables));

foreach ($tables as $t) {
    $file = "$dir/$t.jsonl";
    $out = fopen($file, 'w');
    $off = 0;
    $page = 1000;
    $count = 0;
    $failed = false;
    while (true) {
        [$code, $resp] = api('GET', "$base/rest/v1/$t?select=*", $key, null,
            ["Range: $off-" . ($off + $page - 1), 'Range-Unit: items']);
        if ($code !== 200 && $code !== 206) {
            $failed = true;
            logmsg("ERREUR table $t : HTTP $code " . substr((string) $resp, 0, 150));
            $errors++;
            break;
        }
        $rows = json_decode($resp, true);
        if (!is_array($rows)) {
            $failed = true;
            logmsg("ERREUR table $t : réponse invalide");
            $errors++;
            break;
        }
        foreach ($rows as $r) {
            fwrite($out, json_encode($r, JSON_UNESCAPED_UNICODE) . "\n");
            $count++;
        }
        if (count($rows) < $page) break;
        $off += $page;
    }
    fclose($out);
    if ($failed) {
        // Pas de fichier partiel ou vide qui ferait croire à une sauvegarde complète.
        @unlink($file);
        continue;
    }
    logmsg("table $t : $count lignes");
}

$users = [];
for ($p = 1; $p <= 100; $p++) {
    [$code, $resp] = api('GET', "$base/auth/v1/admin/users?page=$p&per_page=1000", $key);
    $j = json_decode($resp, true);
    $list = is_array($j) && isset($j['users']) ? $j['users'] : (is_array($j) ? $j : []);
    if ($code !== 200 || count($list) === 0) break;
    $users = array_merge($users, $list);
    if (count($list) < 1000) break;
}
file_put_contents("$dir/auth_users.json", json_encode($users, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
logmsg("comptes auth : " . count($users));

if ($mode === 'monthly') {
    [$code, $resp] = api('GET', "$base/storage/v1/bucket", $key);
    $buckets = json_decode($resp, true) ?: [];
    $total = 0;
    foreach ($buckets as $b) {
        $bucket = $b['name'];
        if ($bucket === 'pp-backups') continue;
        $stack = [''];
        while ($stack) {
            $prefix = array_pop($stack);
            $off = 0;
            while (true) {
                [$c2, $r2] = api('POST', "$base/storage/v1/object/list/$bucket", $key,
                    ['prefix' => $prefix, 'limit' => 1000, 'offset' => $off]);
                $items = json_decode($r2, true);
                if ($c2 !== 200 || !is_array($items)) {
                    logmsg("ERREUR storage $bucket/$prefix : HTTP $c2");
                    $errors++;
                    break;
                }
                foreach ($items as $it) {
                    $path = ($prefix === '' ? '' : $prefix . '/') . $it['name'];
                    if (!isset($it['id']) || $it['id'] === null) {
                        $stack[] = $path;
                        continue;
                    }
                    $target = "$dir/storage/$bucket/$path";
                    @mkdir(dirname($target), 0700, true);
                    $fp = fopen($target, 'w');
                    $ch = curl_init("$base/storage/v1/object/$bucket/$path");
                    curl_setopt_array($ch, [CURLOPT_FILE => $fp, CURLOPT_HTTPHEADER => ["apikey: $key"],
                                            CURLOPT_TIMEOUT => 600]);
                    curl_exec($ch);
                    $c3 = curl_getinfo($ch, CURLINFO_HTTP_CODE);
                    curl_close($ch);
                    fclose($fp);
                    if ($c3 !== 200) { @unlink($target); $errors++; } else { $total++; }
                }
                if (count($items) < 1000) break;
                $off += 1000;
            }
        }
    }
    logmsg("fichiers storage : $total");
}

$keep = ['daily' => 25, 'weekly' => 10, 'monthly' => 12][$mode];
$runs = glob("$root/$mode/*", GLOB_ONLYDIR) ?: [];
sort($runs);
foreach (array_slice($runs, 0, max(0, count($runs) - $keep)) as $old) {
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($old, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::CHILD_FIRST);
    foreach ($it as $f) { $f->isDir() ? rmdir($f->getPathname()) : unlink($f->getPathname()); }
    rmdir($old);
    logmsg("ancienne sauvegarde supprimée : $old");
}

logmsg($errors === 0 ? "terminé sans erreur" : "terminé avec $errors erreur(s)");
exit($errors === 0 ? 0 : 1);
