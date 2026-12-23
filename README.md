# Jackbox Ripoff — LAN Party Hub

A single Bun process that hosts party games on your LAN. Phones join as
controllers, the big screen runs a display client that also controls the game.

## Run it

```bash
bun install
bun src/server.ts
```

The terminal prints the LAN URL(s) and a 4-character room code. Open
`<url>/display` on the big screen and `<url>` on phones, then enter the code.

On the test host (openSUSE Leap 16.0 mini PC, `192.168.100.66`) the URLs are
`http://192.168.100.66:3000` and `http://192.168.100.66:3000/display`. If
firewalld is enabled, open the port first:

```bash
sudo firewall-cmd --permanent --add-port=3000/tcp && sudo firewall-cmd --reload
```

For boot-on-start, install `deploy/jackbox-hub.service` (edit its paths first)
and run `systemctl enable --now jackbox-hub`.

## How it works

- `src/hub.ts` — the single owner of session state: lobby, roster, room code,
  and the active game. All clients are untrusted; the server decides everything.
- `src/games/` — games are plugins implementing `GameDefinition`
  (`src/games/types.ts`). Add a folder, export a definition, register it in
  `src/games/registry.ts`. The bundled `example-quiz` is the reference game.
- `public/` — vanilla HTML/JS/CSS clients: `display` (big screen + host
  control) and `player` (phone controller), sharing `ws-client.js`.
- State is in memory only. Restarting the server clears the roster, scores,
  and room code.

## Develop

```bash
bun test          # hub + example-quiz unit tests
bun --watch src/server.ts
```
