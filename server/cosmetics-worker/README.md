# Serwer kosmetykow (creator-cosmetics)

Dzieki niemu gracze z Creator Client widza nawzajem zloty skin ze Statracka Midasa.
Launcher wysyla tu liczbe zabojstw (logowanie jak przy wejsciu na serwer Minecrafta, bez wysylania tokenu),
a mod w grze co 30 s pyta o poziomy graczy dookola.

## Stan
Wdrozony na koncie Cloudflare Krejugamesstudio (Worker `creator-cosmetics`, baza D1 `creator-cosmetics`):
`https://creator-cosmetics.creatorclient.workers.dev` (sprawdzenie: `/api/health`).

## Wdrozenie od nowa (gdyby bylo potrzebne)
W tym folderze:

```
npx wrangler login
npx wrangler d1 create creator-cosmetics        # skopiuj database_id do wrangler.toml
npx wrangler d1 execute creator-cosmetics --remote --file=schema.sql
npx wrangler deploy
```

Launcher domyslnie uzywa `https://creator-cosmetics.creatorclient.workers.dev`
(inny adres mozna wpisac w `config.json` jako `"cosmetics": { "serverUrl": "..." }`).
Darmowy plan Cloudflare (Workers + D1) wystarcza.
