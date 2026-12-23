# Модель марок машин

Состояние на 23.12.2026, ветка `feat/platform-ui`. Числа посчитаны из файлов набора и сохранённых моделей. Чего не знаем, помечено «неизвестно».

## Главное
- Рабочая модель знает 253 модели машин и класс «другое». В каталоге 312 моделей, 59 из них не учатся: меньше 15 машин в наборе.
- Если модель уверена (от 0,5), она почти не ошибается: 272 из 273 на улицах Ташкента, 65 из 68 на трёх новых роликах.
- Но молчит она часто. На новых роликах названо 68 из 118 размеченных машин. **Cobalt узнан в 8 случаях из 21, Tracker в 1 из 21.** Долю этих моделей в потоке по такой модели считать нельзя.
- По большинству моделей проверки на уличной камере нет. Есть только проверка на фото с Викисклада, а она не показывает работу на улице.
- У самой рабочей модели нет своей оценки: она училась на всех фото. Точность ниже измерена на её предшественнице `d2`, кроме трёх роликов.

## Как работает, по шагам
1. **Найти машину.** YOLO11s находит машины в кадре, ByteTrack ведёт каждую под своим номером (`nuqta_cv/detect.py`).
2. **Убрать двойные рамки** одной машины (`doubles`).
3. **Отобрать хорошие кадры** (`usable` в `nuqta_cv/crops.py`): уверенность детектора от 0,6, размер от 90×64 точек, машина не обрезана краем, закрыта не больше чем на 15 %.
4. **Определить модель** (`nuqta_cv/car_net.py`): вырезка сжимается до 224 точек. Сеть DINOv2 small с нашим последним слоем даёт доли по классам. Ответ — среднее по картинке и её отражению.
5. **Сложить весь проезд** (`nuqta_cv/aggregate.py`): берётся среднее по всем кадрам машины. Среднее от 0,5 — пишем модель, ниже — «другое».
6. **Записать только числа**: модель, «проехала» или «стоит», количество за 15 минут. Чёткая вырезка живёт в памяти. На диск при сборе набора попадает только огрублённая: номер и лица не различить (`anonymise`).

«Другое» в отчёте — это и незнакомая машина, и знакомая, в которой модель не уверена.

## Обучение
- Основа: DINOv2 small (Meta, Apache 2.0). Доучивается вся сеть, 24 эпохи.
- За эпоху берётся от 30 до 150 машин каждой модели, «другого» до 400, чтобы частые модели не давили редкие.
- Половина показов фото с Викисклада портится «под камеру»: мелко, наклон, сумерки, сжатие (`like_camera`).
- Рабочие веса: `dataset/model/cars.pt`, набор `dataset/work/s5`: 9115 машин, 10 166 вырезок. Классы, где меньше 15 машин, пропущены. Ни веса, ни набор в git не лежат: **они только на одном компьютере**.
- Вариант с Kaggle (`dataset/model/kaggle/cars.pt`) не лучше и не установлен.
- Повторить обучение: [ноутбук для Kaggle](../services/cv/notebooks/car_model_kaggle.ipynb).

## Источники и лицензии
| Источник | Машин | Лицензия |
|---|---|---|
| Викисклад | 6438 | CC BY-SA (разные версии) 4020, CC0 977, CC BY (разные версии) 906, общественное достояние 500, Attribution 17, GFDL 11, FAL 7 |
| YouTube, 15 роликов | 1541 | CC BY: автор и ссылка записаны |
| YouTube, 2 ролика | 196 | **не записана** |
| Уличные камеры elcat.kg, 4 штуки (Кыргызстан) | 940 | **не записана** |

- Автор и ссылка на каждое фото Викисклада лежат в `cars.json`. При показе самих фото их надо указывать.
- В пакете для Kaggle у роликов YouTube поля автора нет. Поэтому набор там должен быть закрытым.
- Неизвестно: можно ли использовать кадры elcat.kg и двух роликов без лицензии. До ответа выкладывать набор нельзя, а перед коммерческим запуском нужен юрист.
- Неизвестно: распространяются ли условия CC BY-SA на веса, обученные на таких фото. Это тоже к юристу.
- Детектор YOLO11 (Ultralytics) — AGPL-3.0: для закрытого продукта нужна их платная лицензия или другой детектор.
- Кадры Mapillary (CC BY-SA 4.0) скачиваются, но не размечены и в рабочей модели не участвуют.
- Метки ставились по просмотру вырезок. Перепроверял ли их второй человек, не записано. Доля неверных меток неизвестна.

## Точность
Модель `d2`: 211 классов, 6120 машин в обучении. Все места ниже из её обучения исключены целиком. «Верно» — первая догадка. «Названо» — догадка от 0,5, то есть то, что попадёт в отчёт.

| Проверка | Машин | Верно | Верно без «другого» | Названо | Из них верно |
|---|---|---|---|---|---|
| Камера в Джалал-Абаде | 384 | 90 % | 150 из 181 | 141 | 139 |
| Улицы Ташкента, 2 ролика одного автора | 369 | 91 % | 321 из 345 | 273 | 272 |
| Викисклад, чёткие фото | 1094 | 59 % | 59 % | 243 | 237 |
| Викисклад, испорчены «под камеру» | 1094 | 48 % | 48 % | 223 | 209 |

**Осторожно с Джалал-Абадом:** из 181 нашей машины 178 — Matiz. Эта проверка говорит только про Matiz и «другое».

Рабочая модель на трёх роликах, которых не было в обучении, 118 размеченных машин: первая догадка верна у 91, названо 68, из них верно 65.

### По моделям: улицы Ташкента (`d2`)
| Модель | Машин | Верно | Названо | Из них верно |
|---|---|---|---|---|
| Cobalt | 90 | 88 | 75 | 75 |
| Gentra | 60 | 58 | 52 | 51 |
| Matiz | 50 | 49 | 44 | 44 |
| Spark | 50 | 49 | 42 | 42 |
| Nexia 3 | 32 | 31 | 29 | 29 |
| Damas | 19 | 19 | 19 | 19 |
| Nexia 2 | 12 | 12 | 10 | 10 |
| Onix | 5 | 2 | 0 | — |
| Labo | 5 | 0 | 0 | — |
| Tracker | 2 | 0 | 0 | — |

Остальных моделей там от 1 до 5 машин: выводов делать нельзя. «Другое» угадано у 13 из 24.

### По моделям: три новых ролика (рабочая модель)
«Узнано» — названо от 0,5 и верно.

| Модель | Узнано |
|---|---|
| Spark | 14 из 15 |
| Matiz | 10 из 12 |
| Nexia 3 | 12 из 18 |
| Gentra или Lacetti, на глаз не различить | 9 из 13 |
| **Cobalt** | **8 из 21** |
| **Tracker** | **1 из 21** |

Cobalt на одной съёмке узнаётся в 75 случаях из 90, на другой в 8 из 21. Значит, результат сильно зависит от места и ракурса. Почему именно, не выяснено. У Tracker причина виднее: из 127 машин в наборе только 2 сняты на улице, остальные — фото с Викисклада.

## Примеры ошибок
Уверенные, то есть попали бы в отчёт:

| На самом деле | Модель сказала | Где |
|---|---|---|
| Cobalt | Gentra (0,75; 0,66; 0,59) | новый ролик, все три ошибки рабочей модели |
| Nexia 3 | Matiz | Джалал-Абад |
| другая машина | Matiz | Джалал-Абад |
| другая машина | Gentra | Ташкент |
| Gentra | Lacetti | Викисклад |
| BYD Song Plus EV | BYD Song Plus DM-i | Викисклад |
| Mercedes-Benz E-Class | Mercedes-Benz C-Class (0,81) | Викисклад «под камеру» |
| Cobalt | Mercedes-Benz S-Class (0,72) | Викисклад «под камеру» |
| Lada 2105, 2107 | Lada 2108, 2109, 21099 | Викисклад «под камеру» |

Чаще всего путаются близнецы: Gentra и Lacetti, Li Auto L8 и L9, Hongqi H5 и H9, UAZ Patriot и Patriot Pickup, Mercedes E и S. Другой частый случай — модель молчит: Labo уходит в «другое» 5 раз из 5, Matiz на камере Джалал-Абада 28 раз из 178.

## Чего не знаем
- Точность рабочей модели по каждому из 254 классов на улице.
- Работу ночью, в дождь, в снег и на камере заказчика: отдельно не мерили.
- Точность на пути «камера → сайт → отчёт» целиком с этой моделью.
- Сколько в потоке машин из 59 моделей, которых модель не знает.
- Скорость на сервере или мини-компьютере у камеры.

## Что улучшит модель
1. Уличные вырезки Tracker, Cobalt, Onix, Labo с нескольких разных мест. Фото с Викисклада тут помогают слабо.
2. Постоянная проверка на месте, которого нет в обучении, и чтобы там были все ходовые модели, а не один Matiz.
3. Копия весов и набора вне одного компьютера, в закрытом хранилище.

## Каталог: чего нет в модели
Меньше 15 машин в наборе, поэтому такие машины уходят в «другое» или в похожую модель:
Avatr 11, BYD Leopard 5, BYD Sea Lion 06, BYD Seal, BYD Song L, Cadillac Escalade, Changan CS95, Changan Deepal S05, Changan Hunter, Changan Lumin, Changan Qiyuan Q05, Chevrolet Damas Move, Chevrolet Menlo, Chevrolet Spark M200, Daewoo Espero, Daewoo Lanos, Denza D9, Exeed TXL, Exeed VX, Ford Focus, Ford Transit, GAC Aion i60, Geely Atlas, Geely Coolray, Geely EX5, Geely Monjaro, Infiniti QX80, QX56, Isuzu SAZ bus, JAC JS6, JAC M3, JAC S6, JAC X6, Jaecoo J7, Jetour X50, Kia K3, Land Rover Defender, Land Rover Range Rover, Land Rover Range Rover Sport, Land Rover Range Rover Velar, Mercedes-Benz Citaro bus, Nio ES6, Omoda C5, Opel Astra G, H, Opel Vectra, Renault Duster, Renault Logan, Soueast S07, Soueast S09, Subaru Forester, Tank 300, Tank 500, Toyota HiAce, Toyota Hilux, XPeng G6, XPeng P7, Xiaomi SU7, Xiaomi YU7, Yutong bus, Zeekr 7X.

## Все классы рабочей модели
«Группа» — важность для рынка, A самая высокая. «С улицы» — вырезки с камер и роликов, остальное с Викисклада. Две последние графы — первая догадка `d2` на отложенных фото Викисклада; прочерк — не проверялось (таких классов 44). Там, где проверено меньше 10 фото, число случайное.

| Модель | Группа | Машин | Вырезок | С улицы | Чёткие фото | «Под камеру» | С чем путает |
|---|---|---|---|---|---|---|---|
| другое | — | 950 | 1712 | 932 | 4 из 4 | 1 из 4 | Spark 1, Lada Vesta 1 |
| Matiz | A | 632 | 912 | 486 | 26 из 27 | 24 из 27 | Spark 2, Lada 2108, 2109, 21099 1 |
| Spark | A | 602 | 602 | 380 | 40 из 40 | 38 из 40 | Chevrolet Traverse 1, Nissan Sunny 1 |
| Gentra | A | 260 | 260 | 228 | 3 из 6 | 0 из 6 | Lacetti 4, Chevrolet Epica 1 |
| Cobalt | A | 215 | 215 | 186 | 5 из 7 | 2 из 7 | Spark 2, Mercedes-Benz S-Class 1 |
| Nexia 3 | A | 172 | 176 | 151 | 3 из 5 | 3 из 5 | Gentra 2 |
| Tracker | A | 127 | 127 | 2 | 9 из 9 | 6 из 9 | Jetour X70 1, Changan UNI-T 1 |
| Damas | A | 103 | 106 | 59 | 6 из 8 | 5 из 8 | KamAZ truck 1, Mercedes-Benz G-Class 1 |
| Mercedes-Benz G-Class | B | 100 | 100 | 0 | 19 из 19 | 17 из 19 | Haval H6 1, UAZ 469, Hunter 1 |
| Malibu 2 | B | 93 | 93 | 1 | 13 из 17 | 10 из 17 | Chevrolet Monza 3, Porsche Panamera 2 |
| Nexia 2 | A | 89 | 90 | 85 | 0 из 1 | 0 из 1 | Gentra 1 |
| Nexia 1 | A | 81 | 81 | 46 | 7 из 7 | 5 из 7 | Toyota Land Cruiser 200 1, Gentra 1 |
| BYD Chazor | A | 80 | 80 | 0 | 14 из 15 | 9 из 15 | Chery Tiggo 7 Pro 1, Mercedes-Benz S-Class 1 |
| BYD Song Plus DM-i | A | 77 | 77 | 0 | 7 из 16 | 4 из 16 | другое 2, Hyundai Elantra 1 |
| Lacetti | A | 61 | 61 | 0 | 9 из 11 | 7 из 11 | Changan Alsvin 1, Gentra 1 |
| Haval Jolion | A | 59 | 59 | 0 | 10 из 11 | 9 из 11 | Isuzu D-Max 1, Changan Eado 1 |
| Chevrolet Captiva 1 | B | 57 | 57 | 32 | 4 из 6 | 4 из 6 | Gentra 1, Lada 2110, Priora 1 |
| Onix | A | 56 | 56 | 5 | 9 из 11 | 6 из 11 | Nissan Sylphy 1, BYD Han 1 |
| Mercedes-Benz E-Class | B | 49 | 49 | 0 | 5 из 10 | 3 из 10 | Mercedes-Benz S-Class 3, Gentra 1 |
| Mercedes-Benz S-Class | B | 49 | 49 | 0 | 5 из 9 | 4 из 9 | Volvo XC60 1, Mercedes-Benz C-Class 1 |
| Porsche Cayenne | C | 46 | 46 | 0 | 7 из 9 | 6 из 9 | Porsche Macan 2, Nissan Juke 1 |
| BYD Yuan | B | 42 | 42 | 0 | 6 из 10 | 4 из 10 | Nissan Juke 2, Volkswagen ID.4 1 |
| Kia Sonet | A | 42 | 42 | 0 | 5 из 10 | 5 из 10 | Hyundai Creta 3, Chery Tiggo 2 Pro 1 |
| Toyota Camry | B | 40 | 40 | 1 | — | — |  |
| AITO M7 | C | 38 | 38 | 0 | — | — |  |
| GAZ GAZelle | B | 38 | 38 | 17 | 5 из 5 | 4 из 5 | Mercedes-Benz V-Class, Vito 1 |
| Fiat 500 | C | 37 | 37 | 0 | — | — |  |
| Sinotruk HOWO, Golden Prince | C | 37 | 37 | 0 | — | — |  |
| Volvo S90 | D | 37 | 37 | 0 | — | — |  |
| Chery Tiggo 7 Pro | A | 34 | 34 | 0 | 4 из 7 | 4 из 7 | Leapmotor C16 1, BYD Song Pro DM-i 1 |
| Haval M6 | A | 34 | 34 | 0 | 6 из 8 | 6 из 8 | Hongqi HS7 1, Hongqi HS5 1 |
| ZIL 130, 131, 431410 | C | 34 | 34 | 0 | — | — |  |
| BYD Yuan Up | A | 33 | 33 | 0 | — | — |  |
| MAZ truck | C | 33 | 33 | 0 | — | — |  |
| Lada 2105, 2107 | B | 32 | 32 | 8 | 3 из 5 | 3 из 5 | Moskvich 412, 2140 1, Lada 2108, 2109, 21099 1 |
| Honda Accord | D | 30 | 30 | 1 | — | — |  |
| Kia K5 | B | 30 | 30 | 5 | 3 из 6 | 3 из 6 | Malibu 2 1, Mercedes-Benz E-Class 1 |
| Mitsubishi Lancer | D | 30 | 30 | 0 | — | — |  |
| Hyundai Sonata | B | 29 | 29 | 4 | 2 из 4 | 2 из 4 | BMW 3 Series 1, BYD Sea Lion 07 1 |
| Daewoo Tico | B | 28 | 29 | 4 | 6 из 6 | 4 из 6 | Matiz 1, Volkswagen Caravelle 1 |
| Hyundai Accent, Solaris | B | 28 | 28 | 3 | 1 из 6 | 1 из 6 | Changan Alsvin 1, Kia Cerato 1 |
| GAZ 52, 53, 3307 | B | 27 | 27 | 2 | 6 из 6 | 6 из 6 |  |
| Malibu 1 | B | 27 | 27 | 2 | 4 из 5 | 3 из 5 | Kia Optima 1, Nissan Teana 1 |
| BMW X5 | B | 26 | 26 | 1 | 0 из 6 | 0 из 6 | Skoda Kodiaq 1, Mercedes-Benz GLC 1 |
| BMW X6 | B | 26 | 26 | 1 | 0 из 5 | 0 из 5 | BMW X1 1, Volvo S60 1 |
| Hyundai Santa Fe | B | 26 | 26 | 1 | 4 из 5 | 2 из 5 | Kia Seltos 1, Mercedes-Benz G-Class 1 |
| Lada Vesta | B | 26 | 26 | 1 | 4 из 5 | 2 из 5 | Changan Eado 1, Nissan Teana 1 |
| BMW X7 | B | 25 | 25 | 0 | 1 из 5 | 1 из 5 | AITO M9 2, GWM Wingle 7 1 |
| BYD E2 | B | 25 | 25 | 0 | 1 из 5 | 0 из 5 | BYD Song Pro DM-i 2, BYD Chazor 1 |
| BYD Han | B | 25 | 25 | 0 | 3 из 5 | 3 из 5 | BYD Tang EV 1, Porsche Taycan 1 |
| BYD Seagull | B | 25 | 25 | 0 | 5 из 5 | 5 из 5 |  |
| BYD Song Pro DM-i | B | 25 | 25 | 0 | 0 из 5 | 0 из 5 | BYD Chazor 1, BYD Song Plus DM-i 1 |
| Changan SC minivan | B | 25 | 25 | 0 | 5 из 5 | 4 из 5 | Wuling N111 1 |
| Chery Arrizo 6 Pro | B | 25 | 25 | 0 | 4 из 5 | 3 из 5 | Kia Picanto 1, Changan Eado 1 |
| Chery Tiggo 2 Pro | B | 25 | 25 | 0 | 2 из 5 | 1 из 5 | Chery Tiggo 8 Pro 1, Chevrolet Captiva 5 1 |
| Chery Tiggo 8 Pro | B | 25 | 25 | 0 | 3 из 5 | 3 из 5 | Porsche Panamera 1, GWM Wingle 7 1 |
| Chevrolet Captiva 5 | B | 25 | 25 | 0 | 5 из 6 | 4 из 6 | Changan CS35 Plus 1, Lada 2105, 2107 1 |
| Chevrolet Equinox | B | 25 | 25 | 0 | 2 из 5 | 2 из 5 | Lexus RX 1, Malibu 2 1 |
| Chevrolet Niva | B | 25 | 25 | 3 | 4 из 4 | 4 из 4 |  |
| Chevrolet Orlando | B | 25 | 25 | 0 | 5 из 5 | 4 из 5 | Spark 1 |
| Chevrolet Traverse | B | 25 | 25 | 0 | 3 из 6 | 3 из 6 | Hyundai Accent, Solaris 1, Kia Rio 1 |
| Haval Dargo | B | 25 | 25 | 0 | 4 из 5 | 4 из 5 | Lada Vesta 1 |
| Haval H6 | B | 25 | 25 | 0 | 3 из 5 | 1 из 5 | BMW X1 1, BMW X3 1 |
| Hyundai Elantra | B | 25 | 25 | 0 | 0 из 6 | 0 из 6 | Mercedes-Benz C-Class 2, Jetta VS7 1 |
| Hyundai Tucson | B | 25 | 25 | 0 | 2 из 6 | 2 из 6 | Kia Sonet 1, Jetour X70 1 |
| Jetour T2 | B | 25 | 25 | 0 | 5 из 5 | 5 из 5 |  |
| Kia Carnival | B | 25 | 25 | 0 | 0 из 5 | 1 из 5 | BMW X7 2, Kia K8 1 |
| Kia Sorento | B | 25 | 25 | 0 | 1 из 5 | 1 из 5 | Mercedes-Benz CLA 1, BYD E2 1 |
| Kia Sportage | B | 25 | 25 | 0 | 3 из 5 | 3 из 5 | MG ZS 1, MG HS 1 |
| Lada 2108, 2109, 21099 | B | 25 | 25 | 4 | 2 из 5 | 2 из 5 | Lada Niva 4x4 1, BMW 3 Series E36 1 |
| Lada Granta | B | 25 | 25 | 2 | 1 из 5 | 0 из 5 | Gentra 2, другое 1 |
| Lada Largus | B | 25 | 25 | 0 | 4 из 5 | 4 из 5 | BMW X7 1 |
| Leapmotor C10 | B | 25 | 25 | 0 | 3 из 5 | 2 из 5 | Leapmotor C16 1, Lada Vesta 1 |
| Leapmotor C11 | B | 25 | 25 | 0 | 4 из 6 | 4 из 6 | Volkswagen ID.6 2 |
| Leapmotor T03 | D | 25 | 25 | 0 | 6 из 6 | 6 из 6 |  |
| Li Auto L7 | B | 25 | 25 | 0 | 1 из 5 | 0 из 5 | Li Auto L6 1, Mercedes-Benz GLS 1 |
| Li Auto L9 | B | 25 | 25 | 0 | 1 из 5 | 1 из 5 | Li Auto L8 2, Li Auto L6 1 |
| Mercedes-Benz GLE | B | 25 | 25 | 0 | 0 из 5 | 0 из 5 | Mercedes-Benz GLS 1, BYD Song Plus DM-i 1 |
| Porsche Macan | C | 25 | 25 | 0 | 3 из 5 | 2 из 5 | Chevrolet Traverse 1, Li Auto L9 1 |
| Toyota RAV4 | B | 25 | 25 | 0 | 5 из 6 | 5 из 6 | Chevrolet Traverse 1 |
| UAZ Patriot | B | 25 | 25 | 0 | 2 из 5 | 2 из 5 | UAZ Patriot Pickup 2, Mercedes-Benz G-Class 1 |
| Volkswagen ID.4 | B | 25 | 25 | 0 | 4 из 5 | 2 из 5 | Kia Carens 1, Leapmotor B10 1 |
| Volkswagen ID.6 | B | 25 | 25 | 0 | 1 из 5 | 0 из 5 | BYD Chazor 2, Volkswagen ID.4 1 |
| Voyah Free | B | 25 | 25 | 0 | 2 из 5 | 0 из 5 | BYD Chazor 1, другое 1 |
| Zeekr 001 | B | 25 | 25 | 0 | 4 из 6 | 4 из 6 | Malibu 2 1, Spark 1 |
| Zeekr X | C | 25 | 25 | 0 | 5 из 5 | 4 из 5 | Haval Dargo 1 |
| BYD Dolphin | D | 24 | 24 | 0 | 4 из 5 | 3 из 5 | BYD Sea Lion 07 1, Haval Jolion 1 |
| Changan Deepal S07 | B | 24 | 24 | 0 | 5 из 5 | 5 из 5 |  |
| Hyundai Creta | B | 24 | 24 | 0 | 1 из 5 | 1 из 5 | Chery Tiggo 2 Pro 1, Kia Seltos 1 |
| Jetour Dashing | B | 24 | 24 | 0 | 3 из 6 | 3 из 6 | BMW X6 1, Haval Jolion 1 |
| Jetour X70 | B | 24 | 24 | 0 | 2 из 6 | 0 из 6 | Haval M6 1, Chery Tiggo 8 Pro 1 |
| Kia Bongo | B | 24 | 24 | 0 | 5 из 5 | 3 из 5 | Hyundai Porter 1, Damas 1 |
| Lada 2110, Priora | B | 24 | 24 | 0 | 4 из 5 | 5 из 5 |  |
| Lada Niva 4x4 | B | 24 | 24 | 0 | 3 из 5 | 2 из 5 | UAZ Patriot Pickup 1, Kia Bongo 1 |
| Leapmotor B10 | D | 24 | 24 | 0 | 2 из 5 | 2 из 5 | Leapmotor C16 2, Chevrolet Monza 1 |
| Leapmotor C01 | D | 24 | 24 | 0 | 3 из 5 | 3 из 5 | Porsche Cayenne 1, Kia Sonet 1 |
| Leapmotor C16 | A | 24 | 24 | 0 | 3 из 5 | 2 из 5 | BMW X1 1, Li Auto L6 1 |
| Mercedes-Benz C-Class | C | 24 | 24 | 0 | 4 из 5 | 3 из 5 | Kia Rio 1, Nissan Sylphy 1 |
| Porsche Panamera | D | 24 | 24 | 0 | 0 из 5 | 1 из 5 | Tesla Model 3 1, Zeekr 007 1 |
| Toyota Land Cruiser 300 | B | 24 | 24 | 0 | 4 из 6 | 4 из 6 | Li Auto L6 1, Malibu 2 1 |
| UAZ Patriot Pickup | B | 24 | 24 | 0 | 2 из 5 | 3 из 5 | UAZ Patriot 2 |
| Zeekr 007 | D | 24 | 24 | 0 | 3 из 4 | 3 из 4 | BYD Chazor 1 |
| Zeekr 9X | B | 24 | 24 | 0 | 6 из 6 | 4 из 6 | Haval H6 1, Hyundai Santa Fe 1 |
| Isuzu D-Max | B | 23 | 23 | 1 | 3 из 4 | 2 из 4 | GWM Wingle 7 1, другое 1 |
| Isuzu NQR, NPR | B | 23 | 23 | 2 | 2 из 5 | 2 из 5 | другое 2, Kia EV9 1 |
| Kia Seltos | B | 23 | 23 | 0 | 3 из 4 | 3 из 4 | Chevrolet Captiva 1 1 |
| Toyota Land Cruiser Prado | B | 23 | 23 | 0 | 1 из 5 | 0 из 5 | Lexus LX 2, Spark 1 |
| Zeekr 009 | D | 23 | 23 | 0 | 5 из 5 | 4 из 5 | Mercedes-Benz CLA 1 |
| Lada 2101, 2103, 2106 | B | 22 | 22 | 1 | 2 из 4 | 1 из 4 | Lada 2105, 2107 2, Isuzu D-Max 1 |
| Porsche Taycan | C | 22 | 22 | 0 | 3 из 3 | 2 из 3 | AION Y 1 |
| Toyota Land Cruiser 200 | B | 22 | 22 | 0 | 0 из 5 | 1 из 5 | Leapmotor C16 1, Toyota Corolla 1 |
| UAZ Буханка (3962, 2206, 3303) | B | 22 | 22 | 0 | 4 из 5 | 4 из 5 | GAZ GAZelle 1 |
| Hyundai Porter | B | 21 | 21 | 0 | 3 из 4 | 4 из 4 |  |
| Audi 100, A6 C4 | D | 20 | 20 | 0 | — | — |  |
| Audi A8 | D | 20 | 20 | 0 | — | — |  |
| Audi Q5 | D | 20 | 20 | 0 | — | — |  |
| Audi Q8 | D | 20 | 20 | 0 | — | — |  |
| BMW X1 | D | 20 | 20 | 0 | 2 из 4 | 2 из 4 | Audi A6 1, BMW X6 1 |
| BMW X3 | D | 20 | 20 | 0 | 0 из 4 | 0 из 4 | BYD Han 1, BMW 5 Series E34, E39 1 |
| Changan CS35 Plus | D | 20 | 20 | 0 | 3 из 4 | 3 из 4 | Changan CS55 Plus 1 |
| Changan CS55 Plus | D | 20 | 20 | 0 | 2 из 4 | 1 из 4 | Leapmotor B10 1, Haval H6 1 |
| Changan CS75 Plus | D | 20 | 20 | 0 | 3 из 3 | 3 из 3 |  |
| Changan Deepal SL03 | D | 20 | 20 | 0 | 1 из 4 | 1 из 4 | Changan UNI-V 1, BYD Song Plus DM-i 1 |
| Changan Eado | D | 20 | 20 | 0 | 1 из 4 | 0 из 4 | JAC J7 1, Zeekr 009 1 |
| Changan UNI-K | D | 20 | 20 | 0 | 3 из 4 | 2 из 4 | Volvo XC60 1, BYD Song Plus DM-i 1 |
| Changan UNI-T | D | 20 | 20 | 0 | 3 из 4 | 3 из 4 | Onix 1 |
| Changan UNI-V | D | 20 | 20 | 0 | 5 из 5 | 3 из 5 | Porsche Panamera 1, BYD Chazor 1 |
| Dongfeng eπ 008 | A | 20 | 20 | 0 | 0 из 2 | 0 из 2 | Hyundai Elantra 1, Kia EV9 1 |
| Honda CR-V | D | 20 | 20 | 0 | 3 из 4 | 2 из 4 | Jetour Dashing 1, Tracker 1 |
| Honda Fit | D | 20 | 20 | 0 | 3 из 4 | 3 из 4 | Nissan Sunny 1 |
| Honda HR-V | D | 20 | 20 | 0 | 0 из 5 | 0 из 5 | Chevrolet Captiva 1 2, Chery Tiggo 2 Pro 1 |
| Hongqi E-HS9 | D | 20 | 20 | 1 | 2 из 4 | 2 из 4 | Hongqi H9 1, Hyundai Palisade 1 |
| Hongqi E-QM5 | D | 20 | 20 | 0 | 1 из 4 | 0 из 4 | GAZ GAZelle 1, другое 1 |
| Hongqi H5 | D | 20 | 20 | 0 | 0 из 5 | 0 из 5 | Hongqi H9 2, Mercedes-Benz S-Class 2 |
| Hongqi H9 | D | 20 | 20 | 0 | 2 из 4 | 1 из 4 | Toyota RAV4 1, Chevrolet Captiva 1 1 |
| Hongqi HS5 | D | 20 | 20 | 0 | 0 из 4 | 0 из 4 | BYD Yuan 1, Haval Jolion 1 |
| Hongqi HS7 | D | 20 | 20 | 0 | 0 из 5 | 0 из 5 | Kia K9 1, Hongqi HS5 1 |
| Hyundai Elantra MD, AD | D | 20 | 20 | 1 | — | — |  |
| Hyundai Ioniq 5 | D | 20 | 20 | 0 | — | — |  |
| Hyundai Sonata YF, LF | D | 20 | 20 | 0 | — | — |  |
| Kia Mohave | D | 20 | 20 | 0 | — | — |  |
| Kia Picanto | D | 20 | 20 | 0 | 3 из 3 | 3 из 3 |  |
| Kia Rio | D | 20 | 20 | 0 | 2 из 5 | 1 из 5 | Nissan Leaf 1, Nissan Sunny 1 |
| Lexus GX | D | 20 | 20 | 0 | — | — |  |
| Mazda CX-5 | D | 20 | 20 | 0 | — | — |  |
| Mercedes-Benz V-Class, Vito | D | 20 | 20 | 0 | 3 из 5 | 1 из 5 | Gentra 1, Nissan Urvan 1 |
| Mercedes-Benz W124 | D | 20 | 20 | 0 | 1 из 2 | 2 из 2 |  |
| Mitsubishi Outlander | D | 20 | 20 | 0 | — | — |  |
| Nissan Leaf | D | 20 | 20 | 0 | 4 из 4 | 4 из 4 |  |
| Nissan Qashqai | D | 20 | 20 | 0 | 0 из 4 | 0 из 4 | Zeekr 007 1, Hyundai Grandeur, Azera 1 |
| Nissan Sylphy | D | 20 | 20 | 0 | 2 из 4 | 1 из 4 | Tesla Model Y 1, Kia Optima 1 |
| Nissan Teana | D | 20 | 20 | 0 | 2 из 4 | 0 из 4 | Mercedes-Benz S-Class 2, Toyota RAV4 1 |
| Skoda Octavia | D | 20 | 20 | 0 | — | — |  |
| Skoda Rapid | D | 20 | 20 | 0 | — | — |  |
| Skoda Superb | D | 20 | 20 | 0 | — | — |  |
| Toyota Corolla | B | 20 | 20 | 0 | 0 из 4 | 0 из 4 | Haval H6 2, Changan Alsvin 1 |
| Toyota Highlander | D | 20 | 20 | 0 | — | — |  |
| Volkswagen Golf | D | 20 | 20 | 0 | — | — |  |
| Volkswagen Jetta | D | 20 | 20 | 0 | — | — |  |
| Volkswagen Tiguan | D | 20 | 20 | 0 | — | — |  |
| Volkswagen Touareg | D | 20 | 20 | 0 | — | — |  |
| Volvo EX30 | D | 20 | 20 | 0 | 4 из 4 | 3 из 4 | Porsche Taycan 1 |
| Volvo XC90 | D | 20 | 20 | 0 | 4 из 4 | 3 из 4 | BYD Tang EV 1 |
| Audi A4 | D | 19 | 19 | 0 | — | — |  |
| BMW 3 Series E36 | D | 19 | 19 | 1 | 0 из 4 | 0 из 4 | Mercedes-Benz Sprinter 1, Hongqi E-QM5 1 |
| BMW 7 Series | D | 19 | 19 | 0 | 1 из 4 | 1 из 4 | Mercedes-Benz W210, W211 1, Mercedes-Benz S-Class 1 |
| Changan Alsvin | D | 19 | 19 | 0 | 2 из 4 | 2 из 4 | Kia Rio 1, Hongqi HS7 1 |
| GAZ GAZelle Next | B | 19 | 19 | 0 | 2 из 4 | 2 из 4 | MAN truck 1, другое 1 |
| Honda Civic | D | 19 | 19 | 0 | 0 из 4 | 0 из 4 | Kia K9 1, Toyota Corolla 1 |
| Honda e NS1 | D | 19 | 19 | 0 | 3 из 4 | 3 из 4 | BYD Yuan 1 |
| Hyundai Getz | D | 19 | 19 | 0 | — | — |  |
| Labo | A | 19 | 19 | 5 | 1 из 3 | 2 из 3 | GAZ 52, 53, 3307 1 |
| Lexus NX | D | 19 | 19 | 0 | — | — |  |
| Mazda 6 | D | 19 | 19 | 0 | — | — |  |
| Mercedes-Benz CLA | D | 19 | 19 | 0 | 2 из 4 | 0 из 4 | BMW 7 Series 1, Hyundai Accent, Solaris 1 |
| Mercedes-Benz W210, W211 | D | 19 | 19 | 0 | 0 из 3 | 0 из 3 | Nexia 1 2, Audi A6 1 |
| Mitsubishi L200 | D | 19 | 19 | 0 | — | — |  |
| Nissan Altima | D | 19 | 19 | 0 | 1 из 4 | 1 из 4 | Nissan Sylphy 1, Nissan Teana 1 |
| Nissan Sunny | D | 19 | 19 | 0 | 2 из 4 | 1 из 4 | другое 2, Nexia 1 1 |
| Toyota Prius | D | 19 | 19 | 0 | — | — |  |
| Volkswagen Passat | D | 19 | 19 | 0 | — | — |  |
| Volvo XC40 | D | 19 | 19 | 0 | 4 из 4 | 4 из 4 |  |
| Volvo XC60 | D | 19 | 19 | 0 | 2 из 4 | 1 из 4 | Kia K9 1, BMW X3 1 |
| AION S Max | C | 18 | 18 | 0 | 3 из 4 | 3 из 4 | Volkswagen ID.7 1 |
| AION S Plus | C | 18 | 18 | 0 | 3 из 4 | 3 из 4 | Opel Corsa 1 |
| AION Y | C | 18 | 18 | 0 | 3 из 4 | 3 из 4 | Hyundai Staria 1 |
| AITO M9 | C | 18 | 18 | 0 | 0 из 4 | 1 из 4 | Li Auto L9 1, BMW 7 Series 1 |
| Audi A6 | C | 18 | 18 | 0 | 1 из 4 | 1 из 4 | Mercedes-Benz GLC 1, Audi Q7 1 |
| Audi Q7 | C | 18 | 18 | 0 | 1 из 4 | 1 из 4 | BYD Song Pro DM-i 1, Mercedes-Benz GLS 1 |
| BMW 5 Series | C | 18 | 18 | 0 | 1 из 4 | 0 из 4 | BMW 5 Series E34, E39 1, Chevrolet Monza 1 |
| BYD Sea Lion 07 | C | 18 | 18 | 0 | 2 из 4 | 2 из 4 | Mercedes-Benz C-Class 2 |
| BYD Tang EV | C | 18 | 18 | 0 | 2 из 4 | 2 из 4 | BYD Chazor 1, Volvo XC60 1 |
| Chery Tiggo 8 Pro Max | B | 18 | 18 | 0 | — | — |  |
| Chevrolet Epica | B | 18 | 18 | 3 | 1 из 3 | 1 из 3 | Lacetti 1, BMW X6 1 |
| Chevrolet Monza | C | 18 | 18 | 0 | 3 из 3 | 2 из 3 | Malibu 2 1 |
| Chevrolet Tahoe | C | 18 | 18 | 0 | 4 из 4 | 3 из 4 | Toyota Land Cruiser Prado 1 |
| Chevrolet TrailBlazer | C | 18 | 18 | 0 | 0 из 4 | 0 из 4 | Nexia 1 2, Chevrolet Tahoe 1 |
| GAZ Volga 24, 31029, 3110 | C | 18 | 18 | 4 | 3 из 3 | 1 из 3 | Mercedes-Benz W124 1, Lada 2101, 2103, 2106 1 |
| GWM Wingle 7 | C | 18 | 18 | 0 | 3 из 4 | 3 из 4 | Volkswagen ID.4 1 |
| Haval H9 | C | 18 | 18 | 0 | 2 из 4 | 1 из 4 | Toyota Land Cruiser 300 1, Chevrolet Captiva 1 1 |
| Hyundai Grandeur, Azera | C | 18 | 18 | 0 | 0 из 4 | 0 из 4 | Nissan Leaf 1, Malibu 1 1 |
| Hyundai H-1, Starex | C | 18 | 18 | 2 | 2 из 4 | 2 из 4 | Isuzu NQR, NPR 1, Malibu 2 1 |
| Hyundai Palisade | C | 18 | 18 | 0 | 4 из 4 | 3 из 4 | Hongqi H5 1 |
| Hyundai Staria | C | 18 | 18 | 0 | 2 из 4 | 1 из 4 | Mercedes-Benz V-Class, Vito 1, Mercedes-Benz GLS 1 |
| JAC J7 | C | 18 | 18 | 0 | 0 из 4 | 0 из 4 | BYD Chazor 2, BYD Sea Lion 07 1 |
| Jetta VS5 | C | 18 | 18 | 0 | 0 из 4 | 0 из 4 | Hyundai Creta 1, Hyundai Palisade 1 |
| Jetta VS7 | C | 18 | 18 | 0 | 2 из 4 | 1 из 4 | BMW X1 1, Mercedes-Benz S-Class 1 |
| KamAZ truck | B | 18 | 18 | 0 | 2 из 4 | 2 из 4 | MAN truck 2 |
| Kia Cerato | C | 18 | 18 | 0 | 3 из 4 | 2 из 4 | Hyundai Accent, Solaris 1, Kia Rio 1 |
| Kia EV9 | C | 18 | 18 | 0 | 3 из 4 | 3 из 4 | другое 1 |
| Kia K8 | C | 18 | 18 | 0 | — | — |  |
| Kia K9 | C | 18 | 18 | 0 | 0 из 4 | 0 из 4 | BMW X3 1, Jetour X70 1 |
| Kia Optima | D | 18 | 18 | 0 | 2 из 4 | 1 из 4 | Malibu 2 1, Honda Civic 1 |
| Lexus LX | C | 18 | 18 | 0 | 3 из 3 | 1 из 3 | Mercedes-Benz GLS 1, Nissan Sunny 1 |
| Li Auto L8 | B | 18 | 18 | 0 | 0 из 4 | 0 из 4 | Li Auto L9 3, Li Auto L7 1 |
| MAN truck | B | 18 | 18 | 0 | 2 из 4 | 2 из 4 | Isuzu NQR, NPR 2 |
| MG ZS | C | 18 | 18 | 0 | 2 из 4 | 1 из 4 | Chery Tiggo 8 Pro 1, Porsche Macan 1 |
| Mercedes-Benz GLC | C | 18 | 18 | 0 | 2 из 4 | 2 из 4 | Mercedes-Benz C-Class 1, Mercedes-Benz E-Class 1 |
| Mercedes-Benz GLS | C | 18 | 18 | 0 | 1 из 4 | 1 из 4 | Kia K9 1, Haval Dargo 1 |
| Nissan Juke | D | 18 | 18 | 0 | 3 из 4 | 1 из 4 | Hyundai Palisade 1, Nissan Patrol 1 |
| Nissan Patrol | C | 18 | 18 | 0 | 2 из 4 | 2 из 4 | Gentra 1, AITO M9 1 |
| Nissan Urvan | C | 18 | 18 | 0 | 1 из 4 | 2 из 4 | Changan SC minivan 1, GAZ GAZelle 1 |
| Opel Astra | C | 18 | 18 | 0 | 3 из 4 | 2 из 4 | Malibu 2 1, Lacetti 1 |
| Opel Corsa | C | 18 | 18 | 0 | 3 из 4 | 1 из 4 | Haval Jolion 1, MG ZS 1 |
| Skoda Kodiaq | C | 18 | 18 | 0 | 3 из 4 | 2 из 4 | Isuzu D-Max 1, BYD E2 1 |
| Tesla Model 3 | C | 18 | 18 | 0 | 0 из 4 | 0 из 4 | Kia K5 1, Nissan Altima 1 |
| Tesla Model Y | C | 18 | 18 | 0 | 1 из 4 | 1 из 4 | Hyundai Sonata 1, BMW X6 1 |
| Toyota Yaris | D | 18 | 18 | 0 | — | — |  |
| Volkswagen ID.3 | D | 18 | 18 | 0 | — | — |  |
| Volkswagen ID.7 | C | 18 | 18 | 0 | 1 из 4 | 1 из 4 | Porsche Taycan 1, Honda Civic 1 |
| Volvo S60 | D | 18 | 18 | 0 | 2 из 4 | 2 из 4 | Nexia 3 1, BMW 7 Series 1 |
| Wuling N111 | C | 18 | 18 | 0 | 4 из 4 | 4 из 4 |  |
| AION V | C | 17 | 17 | 0 | 3 из 4 | 1 из 4 | BYD Chazor 1, Volkswagen ID.7 1 |
| BMW 5 Series E34, E39 | D | 17 | 17 | 1 | 1 из 3 | 0 из 3 | Hongqi H9 1, BMW 3 Series E36 1 |
| BYD Song Plus EV | B | 17 | 17 | 0 | 2 из 4 | 2 из 4 | BYD Song Plus DM-i 2 |
| Lexus ES | D | 17 | 17 | 0 | — | — |  |
| MG HS | C | 17 | 17 | 0 | 3 из 4 | 2 из 4 | Porsche Macan 1, MG ZS 1 |
| Mitsubishi Pajero | C | 17 | 17 | 0 | 3 из 4 | 3 из 4 | Mercedes-Benz GLS 1 |
| Nissan X-Trail | D | 17 | 17 | 0 | 0 из 4 | 0 из 4 | Chery Tiggo 7 Pro 2, Changan CS75 Plus 1 |
| Opel Crossland | C | 17 | 17 | 0 | 1 из 4 | 0 из 4 | Leapmotor C16 1, Leapmotor C10 1 |
| Opel Mokka | C | 17 | 17 | 0 | 1 из 4 | 1 из 4 | Chery Tiggo 7 Pro 2, Opel Crossland 1 |
| UAZ 469, Hunter | C | 17 | 17 | 0 | 1 из 4 | 1 из 4 | Mercedes-Benz G-Class 2, IZh 2715 1 |
| Volkswagen Polo | D | 17 | 17 | 0 | — | — |  |
| BMW 3 Series | C | 16 | 16 | 0 | 1 из 3 | 1 из 3 | Kia Optima 1, Malibu 2 1 |
| IZh 2715 | C | 16 | 16 | 0 | 3 из 3 | 1 из 3 | Isuzu NQR, NPR 1, Moskvich 412, 2140 1 |
| Kia Carens | B | 16 | 16 | 0 | 2 из 4 | 2 из 4 | BYD Song Plus DM-i 1, Chevrolet Equinox 1 |
| Kia EV6 | C | 16 | 16 | 0 | 3 из 3 | 2 из 3 | другое 1 |
| Li Auto L6 | B | 16 | 16 | 0 | 1 из 3 | 1 из 3 | Leapmotor B10 1, Li Auto L7 1 |
| Moskvich 412, 2140 | C | 16 | 16 | 0 | 3 из 3 | 1 из 3 | Zeekr 009 1, BMW 3 Series 1 |
| Volkswagen Caravelle | C | 16 | 16 | 0 | 2 из 3 | 2 из 3 | Haval H9 1 |
| Lexus RX | C | 15 | 15 | 0 | 1 из 3 | 1 из 3 | Volvo XC90 1, AITO M9 1 |
| Mercedes-Benz Sprinter | C | 15 | 15 | 0 | 1 из 3 | 1 из 3 | другое 1, Isuzu NQR, NPR 1 |
| Shineray X30L | C | 15 | 15 | 0 | — | — |  |
| Volkswagen Caddy | C | 15 | 15 | 0 | — | — |  |
