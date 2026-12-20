# Serwer kosmetykow (creator-cosmetics)

Dzieki niemu gracze z Creator Client widza nawzajem zloty skin ze Statracka Midasa.
Launcher wysyla tu liczbe zabojstw (logowanie jak przy wejsciu na serwer Minecrafta, bez wysylania tokenu),
a mod w grze co 30 s pyta o poziomy graczy dookola.

## Wdrozenie (raz)
W tym folderze, na koncie Cloudflare, na ktorym jest `creator-profile-codes`:

```
npx wrangler login
npx wrangler d1 create creator-cosmetics        # skopiuj database_id do wrangler.toml
npx wrangler d1 execute creator-cosmetics --remote --file=schema.sql
npx wrangler deploy
```

Adres bedzie `https://creator-cosmetics.kubaqbatek.workers.dev` - launcher uzywa go domyslnie
(inny adres mozna wpisac w `config.json` jako `"cosmetics": { "serverUrl": "..." }`).
Sprawdzenie: `https://creator-cosmetics.kubaqbatek.workers.dev/api/health` zwraca `{"ok":true}`.
Darmowy plan Cloudflare (Workers + D1) wystarcza.
