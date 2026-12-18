# Rocket.Chat FOSS 9.1.0 r5

Здесь находятся исходники изменённого Rocket.Chat для одного процесса сервера. В них уже применены правки интерфейса и русской локализации, добавлена локальная служба статусов и отключены обработчики недоступных модулей. Сборка не использует каталоги Enterprise. Исходные интерфейсы данных из `packages/core-typings/src/ee` сохранены для совместимости открытых пакетов. Реализаций Enterprise в этом каталоге нет.

[Dockerfile](Dockerfile) собирает сервер и веб-клиент. [compose.yaml](compose.yaml) запускает готовый образ и одноузловой replica set MongoDB 8.0.40. База и загруженные файлы хранятся в именованных томах Docker.

**Эта инструкция предназначена для новой установки.** Если переносите существующий чат, сначала подготовьте отдельную копию базы и файлов. Не подключайте к этому Compose рабочие тома MongoDB 6 и не запускайте Rocket.Chat 9.1.0 напрямую на базе 6.13.

## 1. Подготовить машину сборки

- Нужен Docker с BuildKit и актуальный Docker Compose с поддержкой `start_interval` и `up --wait` в режиме Linux-контейнеров. Целевая платформа — Linux x86-64 (`linux/amd64`). На Windows подходит Docker Desktop с WSL 2.
- Планируйте около 16 ГиБ памяти для Docker и хотя бы 30 ГиБ свободного места под слои и кэш. На машине сборки нужен доступ к Docker Hub, npm, `static.meteor.com`, `warehouse.meteor.com`, `releases.rocket.chat`, `proxy.golang.org` и хранилищам, на которые они перенаправляют запросы. Node.js, Yarn и Meteor на хосте не требуются.
- Все команды выполняйте в корне исходников рядом с `Dockerfile`. Скопируйте дерево целиком, включая `.yarn`, `.yarnrc.yml`, `.docker` и `apps/meteor/.meteor`. Файл `.docker/links` нужен для восстановления ссылок на ресурсы в Linux после переноса через Windows.

```sh
docker version
docker compose version
docker compose config --quiet
docker build --platform linux/amd64 --progress plain --tag local/rocketchat-foss:9.1.0-r5 .
docker compose pull mongo
```

Команда сборки использует Node.js 24.22.3, Meteor 3.5.2, Yarn 4.18.1 и зафиксированный `yarn.lock`. При временном сетевом сбое повторите ту же команду, чтобы использовать готовые слои. Для запуска на этой же машине переходите к шагу 3.

## 2. Перенести на сервер без интернета

На машине сборки задайте образу MongoDB отдельный локальный тег. После переноса локальный тег позволяет запускать Compose без обращения к реестру.

```sh
docker image tag mongo@sha256:409c6c0c62512e19f2b24460e17d5114ed147d555ef4b782d72c902cb816c81c local/rocketchat-mongo:8.0.40
docker image save --output rocketchat-9.1.0-r5.tar local/rocketchat-foss:9.1.0-r5 local/rocketchat-mongo:8.0.40
```

Перенесите `rocketchat-9.1.0-r5.tar`, `compose.yaml` и эту инструкцию. Сравните SHA-256 архива на обеих машинах. В PowerShell используйте `Get-FileHash .\rocketchat-9.1.0-r5.tar`, в Linux — `sha256sum rocketchat-9.1.0-r5.tar`. Архив содержит два образа. Данные и пароли действующего чата в него не входят.

На целевой машине загрузите образы.

```sh
docker image load --input rocketchat-9.1.0-r5.tar
docker image inspect local/rocketchat-foss:9.1.0-r5 local/rocketchat-mongo:8.0.40 --format '{{.Id}} {{.Architecture}}'
```

Создайте рядом с `compose.yaml` файл `.env` с одной строкой. На машине, где выполнили `docker compose pull mongo` и запускаете чат без переноса, эта строка не нужна.

```dotenv
MONGO_IMAGE=local/rocketchat-mongo:8.0.40
```

## 3. Создать первого администратора

По умолчанию чат доступен только на хосте через [http://127.0.0.1:3000](http://127.0.0.1:3000). Если порт занят, добавьте в `.env` обе строки и далее используйте выбранный адрес.

```dotenv
HTTP_PORT=3100
ROOT_URL=http://127.0.0.1:3100
```

При первом старте на пустой базе передайте почту и надёжный уникальный пароль для пользователя `admin`. Саморегистрация отключена, мастер настройки пропускается. Без начального пароля администратор не создастся. Вводите пароль в приглашении терминала, не записывайте его в репозиторий.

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

Откройте чат, войдите как `admin` и проверьте доступ к панели администрирования. Если пароль забыли передать, повторите шаг с заполненными переменными. Когда администратор уже создан, повторная передача переменных не сбрасывает пароль.

**После успешного входа** удалите начальные значения из окружения и пересоздайте только контейнер чата. До пересоздания пароль доступен в параметрах контейнера тем, у кого есть доступ к Docker. Не публикуйте полный вывод `docker inspect` или `docker compose config`.

В том же окне PowerShell 7 выполните

```powershell
Remove-Item Env:RC_FIRST_ADMIN_EMAIL, Env:RC_FIRST_ADMIN_PASSWORD
```

В том же окне Bash выполните

```bash
unset RC_FIRST_ADMIN_EMAIL RC_FIRST_ADMIN_PASSWORD
```

В обеих оболочках выполните команду ниже, затем повторите вход с сохранённым паролем.

```sh
docker compose up -d --no-deps --force-recreate --wait --wait-timeout 300 --pull never chat
```

## 4. Проверить и обслуживать

```sh
docker compose ps -a
docker compose exec -T mongo mongosh --quiet --eval "db.hello().isWritablePrimary"
docker compose exec -T chat node -e "fetch('http://127.0.0.1:3000/api/info').then(r=>r.json()).then(i=>console.log(i.fossBuild, i.workspaceUrl))"
```

У `mongo` и `chat` должен быть статус `healthy`. Одноразовый `mongo-init` после настройки `rs0` завершается с кодом 0. MongoDB возвращает `true`. Поле `fossBuild` сохраняет значение `9.1.0-lab` для совместимости с r5. Ревизия образа указана в теге `9.1.0-r5`.

| Задача | Команда |
| --- | --- |
| Посмотреть последние события | `docker compose logs --tail 80 chat mongo-init mongo` |
| Остановить с сохранением томов | `docker compose stop` |
| Запустить повторно | `docker compose up -d --wait --wait-timeout 300 --pull never` |
| Применить новый локальный образ | `docker compose up -d --no-deps --force-recreate --wait --wait-timeout 300 --pull never chat` |

Перед обновлением сделайте и проверьте резервные копии базы и файлов. Тома `mongo-data`, `mongo-config` и `uploads` относятся к проекту `rocketchat-foss`. Не используйте `docker compose down -v` для обычного перезапуска, эта команда удалит тома. Сохраняйте имя проекта при повторном запуске.

## Доступ из сети и ограничения

- Для сетевого доступа установите на хосте обратный прокси с HTTPS и поддержкой WebSocket. Направьте трафик на `127.0.0.1:3000` или выбранный порт. Задайте в `.env` внешний адрес, например `ROOT_URL=https://chat.example.org`, и пересоздайте `chat`. Не используйте завершающий слеш.
- База находится во внутренней сети Docker без опубликованного порта и без аутентификации. Такой вариант рассчитан на доверенный хост. Не подключайте к этой сети посторонние контейнеры. Перед эксплуатацией с рабочими данными отдельно настройте аутентификацию MongoDB, резервирование, TLS и контроль доступа.
- Профиль предназначен для локальных аккаунтов без почтовой доставки. В Compose отключены регистрация, почтовый второй фактор, уведомления по почте, Livechat и федерация. Участников добавляет администратор.
- Локальная служба статусов рассчитана на один процесс. Не увеличивайте число реплик `chat`. Enterprise, LDAP, SAML, Marketplace и встроенные звонки в этой сборке недоступны.

Основа — [Rocket.Chat 9.1.0](https://github.com/RocketChat/Rocket.Chat/tree/e206626ed35f1f72b23fc00418ae5054187b3340). Условия распространения приведены в [LICENSE](LICENSE).
