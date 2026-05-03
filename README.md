# MWS AI — Pixel Cloud (loop)

Откройте анимацию в браузере.

## Запуск

В терминале:

```bash
cd "/Users/e.kulikova/mws-ai-pixel-cloud"
python3 -m http.server 5173
```

Потом откройте `http://localhost:5173`.

## Быстрые настройки

В `main.js` можно подкрутить:
- `state.text` — текст (сейчас `MWS AI`)
- `state.sampleStep` — плотность “пикселей”
- `state.period` / `state.hold` — скорость и пауза в собранном состоянии
- `state.colorA` / `state.colorB` — градиент частиц

