# Rocket.Chat FOSS 9.1.0-r6

Исходный код [Rocket.Chat 9.1.0](https://github.com/RocketChat/Rocket.Chat/tree/e206626ed35f1f72b23fc00418ae5054187b3340) с доработками интерфейса, русской локализации и службы статусов пользователей. Сборка работает без модулей Enterprise.

[Dockerfile](Dockerfile) собирает сервер и веб-клиент. [Docker Compose](compose.yaml) запускает один экземпляр Rocket.Chat и MongoDB 8.0.40 с одноузловым набором реплик `rs0`.

## Требования

- Docker с BuildKit и Docker Compose с поддержкой `start_interval` и `up --wait`. Целевая платформа — `linux/amd64`. На Windows используйте Docker Desktop с WSL 2 в режиме Linux-контейнеров.
- Для сборки рекомендуется выделить Docker 16 ГиБ оперативной памяти и не менее 30 ГиБ на диске под образы и кэш.
- На машине сборки нужен доступ к Docker Hub, npm, серверам Meteor, `releases.rocket.chat` и `proxy.golang.org`. Node.js, Yarn и Meteor устанавливаются внутри образа.

## 1. Соберите Rocket.Chat и загрузите образ MongoDB

Выполните команды в корне репозитория, где находятся `Dockerfile` и `compose.yaml`. Для сборки нужны и скрытые файлы, включая `.yarn`, `.yarnrc.yml`, `.docker/links` и `apps/meteor/.meteor`.

```sh
docker compose config --quiet
docker build --platform linux/amd64 --progress plain --tag local/rocketchat-foss:9.1.0-r6 .
docker compose pull mongo
```

Если чат будет работать на этой же машине, переходите к шагу 2.

### Установка на сервер без доступа в интернет

На машине сборки присвойте образу MongoDB локальный тег и сохраните оба образа в архив.

```sh
docker image tag mongo@sha256:409c6c0c62512e19f2b24460e17d5114ed147d555ef4b782d72c902cb816c81c local/rocketchat-mongo:8.0.40
docker image save --output rocketchat-9.1.0-r6.tar local/rocketchat-foss:9.1.0-r6 local/rocketchat-mongo:8.0.40
```

Скопируйте `rocketchat-9.1.0-r6.tar` и `compose.yaml` в один каталог на сервере. Сверьте SHA-256 архива на обеих машинах с помощью `sha256sum` в Linux или `Get-FileHash` в PowerShell. Загрузите образы на сервере.

```sh
docker image load --input rocketchat-9.1.0-r6.tar
```

В файле `.env` рядом с `compose.yaml` укажите локальный образ MongoDB.

```dotenv
MONGO_IMAGE=local/rocketchat-mongo:8.0.40
```

## 2. Настройте адрес чата

По умолчанию чат доступен только на сервере по адресу [http://127.0.0.1:3000](http://127.0.0.1:3000). Для этого варианта дополнительные настройки не нужны.

Если порт занят, добавьте в `.env` рядом с `compose.yaml` две строки.

```dotenv
HTTP_PORT=3100
ROOT_URL=http://127.0.0.1:3100
```

Для доступа из сети настройте на том же сервере обратный прокси с HTTPS и поддержкой WebSocket. Направьте запросы на `127.0.0.1` и порт, указанный в `HTTP_PORT` (по умолчанию `3000`). В `.env` задайте внешний адрес без завершающего слеша, например `ROOT_URL=https://chat.example.org`.

## 3. Запустите сервер и создайте администратора

В каталоге с `compose.yaml` выполните команды для своей оболочки. При первом запуске с пустой базой сервер создаст пользователя `admin` с указанными почтой и паролем. Мастер настройки и саморегистрация отключены.

**PowerShell 7**

```powershell
$env:RC_FIRST_ADMIN_EMAIL = Read-Host "Почта администратора"
$env:RC_FIRST_ADMIN_PASSWORD = Read-Host "Пароль администратора" -MaskInput
docker compose up -d --wait --wait-timeout 300 --pull never
```

**Bash**

```bash
read -r -p "Почта администратора: " RC_FIRST_ADMIN_EMAIL
read -r -s -p "Пароль администратора: " RC_FIRST_ADMIN_PASSWORD
echo
export RC_FIRST_ADMIN_EMAIL RC_FIRST_ADMIN_PASSWORD
docker compose up -d --wait --wait-timeout 300 --pull never
```

Откройте адрес из `ROOT_URL`, войдите как `admin` и проверьте доступ к панели администрирования. Повторный запуск с другими значениями переменных не меняет пароль созданной учётной записи.

### Удалите начальный пароль из окружения

Пока контейнер хранит пароль в переменных окружения, его могут прочитать пользователи с доступом к Docker. После успешного входа очистите переменные в том же терминале.

**PowerShell 7**

```powershell
Remove-Item Env:RC_FIRST_ADMIN_EMAIL, Env:RC_FIRST_ADMIN_PASSWORD
```

**Bash**

```bash
unset RC_FIRST_ADMIN_EMAIL RC_FIRST_ADMIN_PASSWORD
```

Пересоздайте контейнер чата без начальных учётных данных и снова войдите как `admin`.

```sh
docker compose up -d --no-deps --force-recreate --wait --wait-timeout 300 --pull never chat
```

## 4. Проверьте установку

```sh
docker compose ps -a
docker compose exec -T mongo mongosh --quiet --eval "db.hello().isWritablePrimary"
docker compose exec -T chat node -e "fetch('http://127.0.0.1:3000/api/info').then(r=>r.json()).then(i=>console.log(i.version, i.fossBuild, i.workspaceUrl))"
```

- У `mongo` и `chat` должен быть статус `healthy`. Сервис `mongo-init` после настройки `rs0` завершается с кодом `0`.
- MongoDB должна вернуть `true`.
- Последняя команда выводит версию Rocket.Chat, выпуск FOSS (`9.1.0-r6`) и адрес чата. Адрес должен совпадать с `ROOT_URL`.
- Compose проверяет `/readyz` и `/api/info`. При недоступной MongoDB, перегрузке или несовпадении адреса или версии три последовательные неудачные проверки переводят контейнер в `unhealthy`. Для проверки готовности на обратном прокси используйте `/readyz`.

Если запуск не удался, проверьте журналы командой `docker compose logs --tail 80 chat mongo-init mongo`.

## Параметры установки

- Когда автор упоминает пользователя вне комнаты, он может закрыть подсказку, пригласить пользователя или отправить ему в личном сообщении ссылку. Сервер проверяет авторство, состав комнаты и действующие права. Для этих действий доступен только `POST /api/apps/ui.interaction/mention-core`. Установка приложений остаётся отключённой.

- Если внешний сервис аватаров (`Accounts_AvatarExternalProviderUrl`) недоступен или возвращает ошибку, сервер показывает инициалы пользователя. Этот ответ не кэшируется, поэтому при следующем запросе сервер снова обращается к сервису.
- Служба статусов рассчитана на один процесс Rocket.Chat. Запускайте одну реплику `chat`.
- При автоматическом переходе в «Нет на месте» веб-клиент возвращает статус «В сети» при первой активности. Выбранный вручную статус сохраняется. После восстановления связи клиент повторно запрашивает статусы видимых пользователей и подписывается на их обновления.
- В панели статусов показаны текущее число подключений DDP и пик с последнего сброса статистики или запуска сервера. Пик не ограничивает число подключений.
- Настройка «Отключить трансляцию присутствия» в разделе «Устранение неполадок» действует и после перезапуска. Чтобы снова включить трансляцию из панели статусов или через `POST /api/v1/presence.enableBroadcast`, нужны `manage-user-status` и право изменять эту настройку. Если отключение задано через `OVERWRITE_SETTING_Troubleshoot_Disable_Presence_Broadcast=true`, сначала измените конфигурацию сервера.
- Учётные записи создаёт администратор. По умолчанию отключены почтовые уведомления, подтверждение входа по почте, Livechat и федерация.
- MongoDB доступна только во внутренней сети Docker и работает без аутентификации. Используйте доверенный хост. Перед вводом в эксплуатацию настройте аутентификацию MongoDB, ограничьте доступ к сети базы и настройте резервное копирование.
- Данные MongoDB и загруженные файлы хранятся в томах `mongo-data`, `mongo-config` и `uploads`. Для остановки используйте `docker compose stop`, для повторного запуска — `docker compose up -d --wait --wait-timeout 300 --pull never`. Команда `docker compose down -v` удаляет тома.

Условия распространения приведены в [LICENSE](LICENSE).
