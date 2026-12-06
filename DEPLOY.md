# Серверге орналастыру

Бұл нұсқаулық QaidaQashan-ды интернетте Docker Compose арқылы бір серверде іске қосуды сипаттайды. Құрамы екі контейнер:

- `app` — FastAPI, SQLite және жиналған frontend;
- `caddy` — HTTPS сертификатын өзі алатын кері прокси.

Компьютерде ойнау үшін бұл нұсқаулық қажет емес: README-дегі `play.cmd` немесе Linux/macOS пәрмендері бұрынғыдай жұмыс істейді.

Тегін серверге қадам-қадаммен орналастыру: [Oracle Cloud Always Free + DuckDNS](#oracle-cloud-always-free--duckdns).

## Серверге қойылатын талаптар

| Талап | Ұсынылатын мән |
|---|---|
| Жүйе | Ubuntu 24.04 немесе Docker орнатылатын басқа Linux |
| Процессор мен жад | 2 vCPU, 2–4 ГБ RAM |
| Диск | Кемінде 10 ГБ: бейне шамамен 1 ГБ, панорамалар 300 МБ, дерекқор мен көшірмелер |
| Желі | Тұрақты IP мекенжай, 80 және 443 порттары ашық |
| Домен | DNS-те A (қажет болса AAAA) жазбасы сервердің мекенжайына бағытталған |
| Бағдарлама | Docker Engine және Docker Compose плагині |

## ARM (aarch64) серверлері

Бейне ARM серверлерінде де (мысалы, Oracle Cloud-тың Ampere A1 серверінде) өзгеріссіз құрастырылады. 2026 жылғы 6 желтоқсанда тексерілгені:

- **Базалық бейнелер.** `node:24-slim`, `python:3.13-slim` және `caddy:2.10-alpine` `linux/amd64` пен `linux/arm64` үшін шығарылады.
- **Python пакеттері.** `backend/requirements.txt` ішіндегі 22 пакеттің бәрінің aarch64 үшін дайын wheel файлы бар. 20 пакет таза Python. Тек екеуі компиляцияланған: `pydantic_core` (`manylinux2014_aarch64`) және `pillow` (`manylinux_2_28_aarch64`), сондықтан серверде компилятор қажет емес.
  - `pip download --platform manylinux2014_aarch64` пәрмені Pillow 13-ті таппайды, себебі оның wheel файлдарына тек `manylinux_2_28` белгісі қойылған. Бұл қате емес: `python:3.13-slim` бейнесінің glibc нұсқасы 2.28-ден жаңа, сондықтан Docker ішіндегі `pip` бұл файлды орнатады.
- **Құрастыру.** `docker buildx build --platform linux/arm64 .` Windows компьютерінде QEMU эмуляциясы арқылы қатесіз өтті.
- **Эмуляциядағы тексеру.** Дайын бейнеде Python 3.13 `aarch64` архитектурасында жұмыс істеді: 200 оқиға тексерістен өтті, күндік ойын басталды, раундтың суреті Pillow арқылы қайта кодталды, басты бет ашылды.

## Неге Vercel немесе Netlify жарамайды

Ойын деректерді SQLite файлына жазады: ойындар, прогресс, аккаунттар, бөлмелер, сабақтар, сұрау шектері. Сервер панорамаларды жергілікті дискіден оқиды және іске қосылғанда 600 суреттің SHA-256 сомасын тексереді. Serverless платформаларда тұрақты жазылатын диск жоқ, әр сұрау бөлек ортада орындалуы мүмкін, ал 300 МБ сурет функцияның көлем шегінен асады. Сондықтан ойынға диск сақталатын VPS немесе контейнер хостингі керек.

## Баптау айнымалылары

`docker-compose.yml` жанына `.env` файлын жасаңыз. Git оны жүктемейді.

| Айнымалы | Мысал | Мағынасы |
|---|---|---|
| `SITE_ADDRESS` | `qaidaqashan.kz` | Caddy қызмет көрсететін домен. Сол үшін сертификат алынады. Әдепкі мәні — `localhost`. |
| `PUBLIC_URL` | `https://qaidaqashan.kz` | Сабақтың QR-кодындағы мекенжай. |
| `GOOGLE_CLIENT_ID` | `…apps.googleusercontent.com` | Google арқылы кіру. Бос болса, батырма жасырылады. Google Cloud-та сайттың `https://` мекенжайын «Authorized JavaScript origins» тізіміне қосыңыз. |
| `DATABASE_PATH` | `/data/game.sqlite3` | Compose бұл мәнді өзі береді. `/data` — `qaida-data` томы, контейнер қайта жасалса да сақталады. |
| `ROUND_SECONDS` | `120` | Раунд ұзақтығы. |
| `DAILY_TIMEZONE` | `Asia/Qyzylorda` | Күндік тапсырманың күнін анықтайтын уақыт белдеуі. |
| `CONTENT_SECURITY_POLICY` | `report-only` | `report-only` бұзушылықтарды браузер консоліне ғана жазады, `enforce` оларды бұғаттайды, `off` саясатты өшіреді. |
| `CSP_TILE_ORIGINS` | `https://tile.openstreetmap.org` | Көше картасының плиткалары жүктелетін мекенжай. `VITE_TILE_URL` өзгерсе, мұны да өзгертіңіз. |
| `FORWARDED_ALLOW_IPS` | `*` | Uvicorn келушінің IP мекенжайы мен `https` схемасын қай проксиден қабылдайтыны. Compose-та `app` порты сыртқа ашылмағандықтан, `*` қауіпсіз. Сұрау шектері мен HSTS осыған сүйенеді. |
| `HTTP_PORT`, `HTTPS_PORT` | `80`, `443` | Caddy-дің сырттағы порттары. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | `smtp.mail.kz`, `587`, …, `QaidaQashan <no-reply@qaidaqashan.kz>` | Құпиясөзді эл. пошта арқылы қалпына келтіру. 465-порт TLS арқылы, басқа порт STARTTLS арқылы қосылады. Хост, пайдаланушы, құпиясөз, жіберуші және `PUBLIC_URL` берілмесе, «Құпиясөзді ұмыттыңыз ба?» сілтемесі көрінбейді. Хаттағы сілтеме тек `PUBLIC_URL` бойынша жасалады. |

Картаның плиткалары мен Telegram сілтемесі frontend жиналғанда енгізіледі. Оларды `frontend/.env.local` файлына жазыңыз (`frontend/.env.example` үлгісін қараңыз). Сосын бейнені қайта жинаңыз.

`.env` үлгісі:

```sh
SITE_ADDRESS=qaidaqashan.kz
PUBLIC_URL=https://qaidaqashan.kz
GOOGLE_CLIENT_ID=
```

## Іске қосу

Сайт иесінің аты мен байланыс деректері `frontend/src/Pages.tsx` файлындағы `OPERATOR` мәнінде жазылған. Олар «Құпиялылық саясаты» бетінде көрсетіледі. Сайт басқа адамға өтсе, оларды өзгертіңіз. Тіркелмеген ойыншылардың деректерін өшіру сұраулары сол мекенжайға келеді.

`assets/source` қалтасындағы бастапқы PNG файлдарын (шамамен 570 МБ) серверге жүктемеу үшін репозиторийді ішінара көшіріңіз:

```sh
git clone --filter=blob:none --no-checkout https://github.com/Yesqat/QaidaQashan.git
cd QaidaQashan
git sparse-checkout set --no-cone '/*' '!/assets/source/'
git checkout main
nano .env
docker compose up -d --build
docker compose logs -f app
```

`app` іске қосылғанда миграциялар орындалады және барлық сурет тексеріледі. Бұл бірнеше секунд алады. Бұдан кейін сайт `https://<домен>` мекенжайында ашылады.

Сайт жұмыс істеп тұрғанын тексеру:

```sh
docker compose ps
curl -I https://qaidaqashan.kz/api/info
```

Caddy `/assets/web/<id>/desktop.webp` сияқты панорамаларды дискіден `Cache-Control: public, max-age=31536000, immutable` тақырыбымен өзі береді. Бұл қауіпсіз, себебі жарияланған сурет өзгерсе, оған әрдайым жаңа ID беріледі: `tools/pano/export.js` тексерілген ID-ді қайта экспорттауға жол бермейді. Қалған сұрауларды Caddy `app` контейнеріне жібереді. Компьютерде ойнағанда FastAPI бұл суреттерді өзі береді.

### Қауіпсіздік тақырыптары

Қосымша да, Caddy де `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy` тақырыптарын жібереді. `Strict-Transport-Security` тек HTTPS арқылы жіберіледі.

Content-Security-Policy әдепкі бойынша `report-only` режимінде тұр. Сайтты ашып, браузер консолінде «Content Security Policy» ескертулері жоқ екеніне көз жеткізіңіз: ойын, карта, көше картасы, панорама, Google арқылы кіру және QR-код тексерілуі керек. Ескерту болмаса, `.env` файлына `CONTENT_SECURITY_POLICY=enforce` жазып, `docker compose up -d` пәрменін қайта орындаңыз.

### Сұрау шектері

Кіру, тіркелу, бөлме ашу және сабаққа қосылу сұраулары IP мекенжай бойынша шектеледі (`backend/ratelimit.py`). Шектен асқанда сервер 429 кодын және қазақша хабар қайтарады. Бір мектептің оқушылары бір IP мекенжайдан шықса да, бір сабаққа 20 оқушы бірге қосыла алады. Uvicorn-ды прокси артында `--proxy-headers` параметрінсіз іске қоспаңыз, әйтпесе барлық келуші проксидің бір мекенжайынан келгендей көрінеді.

## Сақтық көшірме

Дерекқор — `qaida-data` томындағы бір SQLite файлы. Оны жұмыс үстінде қауіпсіз көшіру үшін SQLite-тың `.backup` пәрмені қолданылады. Файлды жай көшіруге болмайды: WAL журналы ескерілмей қалады.

`scripts/backup.sh` уақыт белгісі бар көшірме жасайды және соңғы N көшірмені ғана сақтайды:

```sh
# Контейнердегі дерекқордан /var/backups/qaidaqashan қалтасына, соңғы 14 көшірме.
sudo mkdir -p /var/backups/qaidaqashan
sudo scripts/backup.sh --compose /var/backups/qaidaqashan 14
```

Күн сайын түнгі 03:30-да көшіру үшін `sudo crontab -e` ішіне:

```cron
30 3 * * * cd /opt/QaidaQashan && scripts/backup.sh --compose /var/backups/qaidaqashan 14
```

Көшірмелерді басқа серверге немесе бұлтқа да жіберіп отырыңыз. Бір дискіде тұрған көшірме диск істен шыққанда құтқармайды.

Қалпына келтіру:

```sh
docker compose stop app
docker compose run --rm -v /var/backups/qaidaqashan:/backup app \
  sh -c 'cp /backup/game-YYYYMMDD-HHMMSS.sqlite3 /data/game.sqlite3 && rm -f /data/game.sqlite3-wal /data/game.sqlite3-shm'
docker compose start app
```

### Litestream (қосымша)

[Litestream](https://litestream.io/) SQLite өзгерістерін S3 үйлесімді қоймаға бірнеше секунд сайын үздіксіз жібереді. Сервер толық жоғалса, соңғы бірнеше секундқа дейінгі деректі қалпына келтіруге болады. Ол үшін `litestream` контейнерін `qaida-data` томына қосып, `litestream.yml` файлында қойманы көрсету керек. Бұл баптау репозиторийге енгізілген жоқ, қажет болса бөлек қосылады. Litestream қосылса да, `scripts/backup.sh` арқылы жасалатын күнделікті көшірмелерді қалдырыңыз.

## Жаңарту және миграциялар

1. Сақтық көшірме жасаңыз: `scripts/backup.sh --compose …`.
2. Жаңа кодты алыңыз: `git pull`.
3. Қайта жинап, іске қосыңыз: `docker compose up -d --build`.

Миграциялар тек қосымша өзгерістер енгізеді. Олар `app` іске қосылғанда бір транзакцияда орындалады. Ойындар, прогресс, аккаунттар, бөлмелер мен сабақтар сақталады. Жаңа нұсқа дерекқорды жаңартқаннан кейін ескі нұсқа оны аша алмайды, ал алдыңғы нұсқаға қайту үшін көшірмеден қалпына келтіру керек. Сондықтан 1-қадамды өткізіп жібермеңіз.

Ескірген деректер өздігінен тазаланады: сервер іске қосылғанда, содан кейін сағат сайын.

- **Өшірілетіні:** мерзімі өткен кіру сессиялары, ескі сұрау шектері, мерзімі өткен әрі ешкімнің белсенді ойыны емес классикалық, күндік және жаттығу ойындары.
- **Өшірілмейтіні:**
  - сабақ пен екеуара ойындар, өйткені рейтинг пен сабақ есебі соларды оқиды;
  - прогресс;
  - күндік тапсырма жинақтары.

## Репозиторий көлемі

Қазір `.git` шамамен 850 МБ. Оның негізгі бөлігі `assets/source` ішіндегі бастапқы PNG файлдары (шамамен 570 МБ). Олар Git LFS-те емес, кәдімгі Git файлдары ретінде сақталған. Ойынға тек `assets/web` (шамамен 300 МБ) пен `assets/prompts` керек. Төмендегі нұсқалардың бәрін тек қолмен орындау керек.

1. **Тек серверде жеңілдету.** Жоғарыдағы `--filter=blob:none` және `sparse-checkout` пәрмендерімен клондау `assets/source` файлдарын жүктемейді. Тарих өзгермейді, ешкімге әсер етпейді. CI да осылай істейді.
2. **Болашақ PNG файлдары үшін Git LFS.** Төмендегі пәрмендерден кейін жаңа және өзгерген PNG файлдары LFS-ке түседі:

   ```sh
   git lfs install
   git lfs track "assets/source/*.png"
   git add .gitattributes
   git commit -m "Track source PNGs with Git LFS"
   ```

   Бұрынғы тарих өзгермейді, сондықтан клон көлемі бірден азаймайды. GitHub LFS-тің тегін шегі шектеулі.
3. **Бастапқы PNG файлдарын репозиторийден шығару.** Файлдарды бөлек қоймаға қоясыз (мысалы, GitHub Release-тегі архив немесе бұлт қоймасы), ал `assets/source` бос қалады. Тарихтан да толық өшіру үшін `git filter-repo` немесе `git lfs migrate import` керек. Бұл тарихты қайта жазады: `force-push` қажет болады, ашық PR-лар мен барлық клондар ескіреді. Мұны тек көшірме жасағаннан кейін және барлық әзірлеушілермен келісіп барып істеңіз.

`assets/source` өшірілсе, `backend.publish --publish` жаңа суреттерді тексере алмайды. Бұл файлдарды суреттер жарияланатын компьютерде сақтаңыз.

## Oracle Cloud Always Free + DuckDNS

Бұл бөлім сайтты Oracle Cloud-тың тегін (Always Free) серверіне және DuckDNS-тің тегін доменіне орналастыруды қадам-қадаммен сипаттайды. Мысалдағы домен — `qaidaqashan.duckdns.org`. `IP` деген жерге сервердің public IPv4 мекенжайын қойыңыз.

### 1. Oracle аккаунтын ашу

[oracle.com/cloud/free](https://www.oracle.com/cloud/free/) бетінде тіркеліңіз. Карта деректері тексеру үшін сұралады.

**Home Region** таңдауына мұқият болыңыз: оны кейін өзгертуге болмайды, ал Always Free серверлері тек сол аймақта жасалады. Өзіңізге жақын әрі A1 серверлері бар аймақты таңдаңыз.

### 2. Сервер (VM) жасау

Консольде: **Compute → Instances → Create instance**.

| Баптау | Мәні |
|---|---|
| Image | Canonical Ubuntu 24.04 |
| Shape | `VM.Standard.A1.Flex` (Ampere, ARM), 2 OCPU, 12 ГБ жад |
| Networking | Жаңа немесе бар VCN, public subnet, **Assign a public IPv4 address** қосулы |
| SSH keys | **Generate a key pair for me** → **Save private key**. Файлды `oracle.key` деп сақтаңыз |

Жасау кезінде **Out of host capacity** қатесі шықса, ол аймақта бос A1 сервері жоқ деген сөз. Не істеуге болады:

- басқа **Availability Domain** (AD-1, AD-2, AD-3) таңдап, қайта көріңіз;
- 1 OCPU / 6 ГБ сияқты кішірек өлшем таңдаңыз;
- бірнеше сағаттан немесе келесі күні қайталаңыз.

Соңғы амал — `VM.Standard.E2.1.Micro` (AMD, 1 ГБ RAM). Ойын онда да жұмыс істейді, бірақ бейнені құрастыру баяу болады. Жад 2 ГБ-тан аз болғандықтан, `server-setup.sh` 4 ГБ swap қосады.

Сервер жасалған соң оның бетінен **Public IPv4 address** мәнін жазып алыңыз.

### 3. Oracle желісінде порттарды ашу

**Networking → Virtual Cloud Networks →** VCN-іңіз **→ Security Lists → Default Security List → Add Ingress Rules**. Үш ереже қосыңыз:

| Source CIDR | IP Protocol | Destination Port | Не үшін |
|---|---|---|---|
| `0.0.0.0/0` | TCP | `80` | HTTP және Let's Encrypt тексеруі |
| `0.0.0.0/0` | TCP | `443` | HTTPS |
| `0.0.0.0/0` | UDP | `443` | HTTP/3 (міндетті емес) |

22-порт (SSH) әдепкі бойынша ашық тұрады. Сервердің ішкі брандмауэрін (iptables) 5-қадамдағы скрипт ашады.

### 4. Windows PowerShell-ден SSH арқылы кіру

Кілтті `.ssh` қалтасына көшіріп, серверге кіріңіз:

```powershell
New-Item -ItemType Directory -Force $HOME\.ssh
Move-Item $HOME\Downloads\oracle.key $HOME\.ssh\oracle.key
ssh -i $HOME\.ssh\oracle.key ubuntu@IP
```

Алғаш кіргенде `Are you sure you want to continue connecting` сұрағына `yes` деп жауап беріңіз.

`WARNING: UNPROTECTED PRIVATE KEY FILE!` немесе `bad permissions` қатесі шықса, кілтті тек өзіңіз оқитындай етіңіз:

```powershell
icacls $HOME\.ssh\oracle.key /inheritance:r
icacls $HOME\.ssh\oracle.key /grant:r "$($env:USERNAME):(R)"
```

### 5. Репозиторийді көшіру және серверді баптау

Серверде мына пәрмендерді орындаңыз. Олар репозиторийді `assets/source` қалтасынсыз (шамамен 570 МБ) көшіреді, сосын серверді баптайды:

```sh
sudo mkdir -p /opt/QaidaQashan
sudo chown ubuntu:ubuntu /opt/QaidaQashan
git clone --filter=blob:none --no-checkout https://github.com/Yesqat/QaidaQashan.git /opt/QaidaQashan
cd /opt/QaidaQashan
git sparse-checkout set --no-cone '/*' '!/assets/source/'
git checkout main
sudo scripts/server-setup.sh
exit
```

Репозиторий жабық (private) болса, `git clone` GitHub логині мен Personal Access Token-ді сұрайды.

`scripts/server-setup.sh` мыналарды істейді:

- пакеттерді жаңартады және Docker-ді Docker-дің ресми репозиторийінен орнатады;
- `ubuntu` пайдаланушысын `docker` тобына қосады;
- iptables-те 80 және 443 порттарын ашады және ережелерді сақтайды;
- жад 2 ГБ-тан аз болса, swap қосады;
- `/var/backups/qaidaqashan` қалтасын жасайды.

Скриптті қайта іске қосуға болады: бар баптауларды ол қайталамайды. Соңындағы `exit` маңызды: `docker` тобы күшіне ену үшін SSH-қа қайта кіру керек.

### 6. DuckDNS домені

1. [duckdns.org](https://www.duckdns.org/) сайтына GitHub, Google немесе басқа аккаунтпен кіріңіз.
2. **sub domain** өрісіне `qaidaqashan` деп жазып, **add domain** басыңыз.
3. **current ip** өрісіне сервердің IP мекенжайын жазып, **update ip** басыңыз.
4. Компьютерде тексеріңіз. Жауапта сервердің IP мекенжайы көрінуі керек:

   ```powershell
   nslookup qaidaqashan.duckdns.org
   ```

Сервердің public IP мекенжайы сервер жойылмайынша (terminate) өзгермейді. Егер сервер қайта жасалса немесе IP өзгерсе, DuckDNS-те жаңа мекенжайды жазыңыз.

### 7. Баптаулар

Серверге қайта кіріп, `.env` файлын үлгіден жасаңыз:

```sh
cd /opt/QaidaQashan
cp deploy.env.example .env
nano .env
```

Ең болмағанда екі жолды өзгертіңіз:

```sh
SITE_ADDRESS=qaidaqashan.duckdns.org
PUBLIC_URL=https://qaidaqashan.duckdns.org
```

Қалғаны міндетті емес:

- **Google арқылы кіру:** `GOOGLE_CLIENT_ID` жолын толтырыңыз. Google Cloud-тағы «Authorized JavaScript origins» тізіміне `https://qaidaqashan.duckdns.org` мекенжайын қосыңыз.
- **Құпиясөзді қалпына келтіру:** `SMTP_*` жолдарын толтырыңыз. Gmail-де `SMTP_PASSWORD` — аккаунттың құпиясөзі емес, App Password.

`.env` файлын Git жүктемейді. Сақтау: `Ctrl+O`, `Enter`, шығу: `Ctrl+X`.

**Telegram батырмасы** керек болса, бейнені құрастырмас бұрын `frontend/.env.local` файлын жасаңыз:

```sh
echo 'VITE_TELEGRAM_URL=https://t.me/yeskatx' > frontend/.env.local
```

### 8. Іске қосу

```sh
docker compose up -d --build
docker compose logs -f app
```

Алғашқы құрастыру ұзаққа созылады, себебі frontend жиналып, Python пакеттері орнатылады. A1 серверінде бұл бірнеше минут алады, E2.1.Micro серверінде жарты сағатқа дейін созылуы мүмкін. Логта `Application startup complete` жазуы шыққанда, `Ctrl+C` басыңыз: контейнер жұмысын жалғастырады.

Тексеру:

```sh
docker compose ps
curl -I https://qaidaqashan.duckdns.org/api/info
```

Екі контейнер де `running` (`app` — `healthy`) болуы керек, ал `curl` `HTTP/2 200` қайтаруы керек. Caddy сертификатты алғашқы сұрауда алады, сондықтан бірінші жауап бірнеше секунд кешігуі мүмкін.

Раундтың суреттері алғаш сұралғанда қайта кодталып, `/data/round-cache` қалтасында сақталады. Ойыншылар бірінші раундты күтпеуі үшін барлық көшірмені алдын ала дайындап қоюға болады. Бұл бірнеше минут алады, ал сайт осы уақытта да жұмыс істей береді:

```sh
docker compose exec -d app python -m backend.round_cache --workers 2
```

### 9. Браузерде тексеру

1. `https://qaidaqashan.duckdns.org` ашып, бес раундтық толық ойын ойнаңыз.
2. Мұғалім ретінде тіркеліп, сабақ ашыңыз. Телефонның камерасымен QR-кодты сканерлеп, сабаққа қосылыңыз. Мекенжай `https://qaidaqashan.duckdns.org/...` болуы керек.
3. Браузердің консолін ашыңыз (`F12` → Console). «Content Security Policy» ескертулері болмауы керек.
4. Ескерту болмаса, `.env` файлындағы `CONTENT_SECURITY_POLICY=report-only` жолын `enforce` деп өзгертіп, `docker compose up -d` пәрменін қайта орындаңыз.

### 10. Күнделікті сақтық көшірме

`sudo crontab -e` ашып, файлдың соңына мына жолды қосыңыз. Ол күн сайын 03:30-да көшірме жасайды және соңғы 14 көшірмені сақтайды:

```cron
30 3 * * * cd /opt/QaidaQashan && scripts/backup.sh --compose /var/backups/qaidaqashan 14
```

Бірден тексеру үшін:

```sh
sudo scripts/backup.sh --compose /var/backups/qaidaqashan 14
ls -l /var/backups/qaidaqashan
```

Көшірмелерді өз компьютеріңізге PowerShell арқылы жүктеп алыңыз:

```powershell
scp -i $HOME\.ssh\oracle.key "ubuntu@IP:/var/backups/qaidaqashan/game-*.sqlite3" .
```

Көшірмелерде эл. пошталар мен құпиясөз хэштері бар. Оларды сенімді жерде сақтаңыз.

### 11. Жаңарту

Әрдайым осы ретпен:

```sh
cd /opt/QaidaQashan
sudo scripts/backup.sh --compose /var/backups/qaidaqashan 14
git pull
docker compose up -d --build
```

### 12. Ақаулар

**Сайт ашылмайды:**

- Oracle Security List-те 80 және 443 порттары ашық па (3-қадам)?
- Сервердің iptables ережелері: `sudo iptables -L INPUT -n --line-numbers`. 80 және 443 порттарының `ACCEPT` ережелері `REJECT` ережесінен жоғары тұруы керек. Болмаса, `sudo scripts/server-setup.sh` қайта іске қосыңыз.
- DNS: `nslookup qaidaqashan.duckdns.org` сервердің IP мекенжайын қайтара ма?
- Контейнерлер: `docker compose ps`, `docker compose logs app`, `docker compose logs caddy`.

**Let's Encrypt сертификаты алынбайды.** `docker compose logs caddy` ішінен қатені іздеңіз:

- `.env` файлындағы `SITE_ADDRESS` дұрыс па, `docker compose up -d` қайта орындалды ма?
- Домен сервердің IP мекенжайына бағытталған ба, 80 және 443 порттары интернеттен ашық па? Let's Encrypt сайтты сырттан тексереді.
- Логта `rateLimited` немесе `too many` жазуы болса, Let's Encrypt шегіне жеттіңіз. Бірнеше сағат күтіп, қайта көріңіз. Caddy өздігінен қайталап отырады.

**Oracle серверді қайтарып алуы мүмкін.** Always Free серверлері ұзақ уақыт бос тұрса (жүктемесі өте төмен болса), Oracle оларды тоқтатуы мүмкін. Бос тұрған серверге қатысты нақты шарттар Oracle құжатының [Always Free Resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) бетінде жазылған. Олар өзгеруі мүмкін, сондықтан сол бетті өзіңіз тексеріп отырыңыз. Аккаунтты Pay As You Go түріне ауыстырсаңыз, Always Free ресурстары тегін қалады, бірақ шектен тыс ресурс ақылы болады. Қандай жағдай болса да, 10-қадамдағы көшірмелерді өз компьютеріңізге жүктеп отырыңыз.
