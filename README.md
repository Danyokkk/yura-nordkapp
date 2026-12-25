# Юра Білий: Київ – Нордкап наживо

Жива 3D-карта подорожі автостопом: де зараз Юра, яка там погода й світло, скільки лишилось і чи встигне він до дедлайну. Мова сайту українська.

## Запуск

Потрібен Node.js 26.

```
npm install
npm run dev       # розробка, http://localhost:5173
npm test          # перевірки обчислень і серверної частини
npm run build     # готовий сайт у dist
npm run preview   # перегляд готового сайту, http://localhost:4173
```

## Публікація на Vercel

Add New → Project → імпортувати цей репозиторій → Deploy. Усі налаштування вже у `vercel.json`, змінні й сховище не потрібні.

| Адреса | Що робить |
| --- | --- |
| `/api/track` | запис маршруту; `?after=СЕКУНДА` віддає лише новіші точки |
| `/api/record` | те саме за таймером кожні 15 хвилин, щоб запис ішов і без відвідувачів |
| `/api/weather` | температури вздовж маршруту, один запит на 15 хвилин для всіх |
| `/api/route` | дорога від OSRM, якщо браузер не може отримати її сам |

Основа запису лежить у `public/data/track-seed.json`. Новіші точки зберігаються в Runtime Cache від Vercel.

## Як влаштовано

- `src/core` – маршрут, відстані, темп, шанс, прогноз, сонце; без браузера, тому й перевіряється тестами
- `src/data` – джерела даних
- `src/map` – карта на MapLibre GL
- `src/three` – сцена «Поруч» і фігура на карті на three.js
- `src/ui`, `src/styles` – інтерфейс
- `server`, `api` – серверні функції

## Дані й подяки

Координати: RealtimeIRL. Ефір: Twitch, decapi.me. Карта: OpenFreeMap, © OpenMapTiles, © OpenStreetMap, рельєф © Mapterhorn, супутник Esri. Планета: NASA Blue Marble і Black Marble. Кордони: Natural Earth. Дороги: OSRM. Погода: Open-Meteo. Сонячна активність: NOAA SWPC.

Шрифти: Road UA (Андрій Константинов, Mint Type, [CC BY-ND 4.0](https://github.com/agentyzmin/Road-UA-Font)), Fixel Text (MacPaw, OFL).

Це неофіційна сторінка підтримки. Уся подорож належить Юрі.
