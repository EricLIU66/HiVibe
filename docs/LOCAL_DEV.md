# Local Development

## Install

```bash
npm install
```

## Run

API:

```bash
npm run dev:api
```

Web:

```bash
npm run dev:web
```

## Creating an Event

`POST http://localhost:5174/api/events`

Body:

```json
{ "title": "My Event", "settings": { "requireLogin": false, "preModeration": false } }
```
