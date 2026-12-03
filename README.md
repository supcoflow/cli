# supcoflow

The [Supcoflow](https://app.supcoflow.dev) terminal: sign in and manage the support chat from the console,
or from a code assistant that runs the commands for you.

It signs you in and out, shows which account you are using, connects the repo with the GitHub App, creates
its project, configures the chat, puts it in the app, and checks that a problem reaches an issue. (Since 0.12.1: it also reads the project's reports and, for an agent with its own key, reads a report, asks for the pass and delivers its result.)

## Install

Node 24 or newer is required.

```bash
npx supcoflow login
```

## The commands

The command names are in English. The Spanish names of 0.7.0 (`quien-soy`, `guia publicar`,
`--autorizo-gasto`, `--modo relevar|guardar`…) still work as hidden aliases; `describe` and `--help` only show
the English ones.

From 0.12.0, `diagnose --json` and `test --json` (without `--authorize-spend`, and with `--dry-run`) are short by default; `--full` gives the whole detail as before, and `describe <command>` describes one command only. In 0.11.x those commands print the whole detail and have neither.

| Command | What it does |
|---|---|
| `supcoflow` | With no command: a short status (who you are, the repo, the project, what's set up) and the next step to take. It never fails for lack of a session or of network: it says what it knows and points at `supcoflow login`. `--json` prints it as one line (`estado.siguiente_paso` is the next step); `--repo owner/repo` picks the repo. The full help is `supcoflow --help`. |
| `supcoflow login` | Opens the approval page in your browser and shows the link and the code too (the browser from 0.11.1; 0.11.0 only shows them, see [The contract](#the-contract)); you approve it in the console and the terminal keeps its key. |
| `supcoflow login --start` | The first step alone: asks for the code, opens the link in your browser (from 0.11.1; 0.11.0 only shows the link, see [The contract](#the-contract)) and exits 5 with the link and the code. |
| `supcoflow login --wait` | The second step: waits for the approval up to 90 s. If it hasn't arrived, exits 5: run it again. |
| `supcoflow logout` | Revokes the key in use and deletes it from this machine. |
| `supcoflow whoami` | Which key the terminal runs with, on whose behalf and in which team. |
| `supcoflow repo connect` | Connects this folder's repo with the GitHub App: it opens the link in your browser and shows it (the browser from 0.11.1; 0.11.0 only shows it, see [The contract](#the-contract)), and you install the App on GitHub if needed and confirm it in the console. Without a terminal, `--start` and then `--wait`, like `login`. |
| `supcoflow project create` | Creates (or reuses) the project of the connected repo and records it in `.supcoflow/proyecto.json`. If the engine can't work out the install command, `--install "…"` (`--test` is accepted but not used today). |
| `supcoflow project show` | The repo's project: branch, commands and the state of the GitHub App, starting with who you are: «You're @login in team T; repo O/R; project P (existing)». |
| `supcoflow guide check` | Checks the guide against the engine without publishing anything: the folder `.supcoflow/knowledge/` if it has `.md` documents, otherwise `.supcoflow/guide.md`. |
| `supcoflow guide publish` | Uploads the guide directly (the folder as one version, or `.supcoflow/guide.md`), with the commit and branch your clone declares, not verified in GitHub. `--from-github` verifies against the main branch instead of uploading. |
| `supcoflow guide show` | Shows the active guide, where it comes from, which file it was read from and whether the branch is still up to date. |
| `supcoflow guide use --source repo\|agent` | Chooses which guide is active. |
| `supcoflow guide versions` | The guide that governs now and the repo's publications, newest first; at most one says «live». |
| `supcoflow guide stale --base origin/main` | Warns when a change touches code a document explains and doesn't touch the document. No AI, no engine, no sign-in (see «Keep the folder up to date»). |
| `supcoflow widget` | What to paste into the app to get the chat (see «Put the chat in the app»). |
| `supcoflow install record --skill 0.7.1 --file app/_supcoflow/support-chat.tsx` | Records in `.supcoflow/instalacion.json` which versions the chat was installed with, what was installed (the widget or the app's own interface), which files it lives in and which presentation contract it follows. |
| `supcoflow agents show\|set-key\|check\|remove\|configure` | The AI account of each agent (the chat and the triage agent): see its state, set or replace the key, check it again, remove it, and choose the chat's model (see «The AI accounts of the agents»). |
| `supcoflow reports list\|show\|investigate` | The project's reports as a person sees them in the console: the list with each state, one report's journey, and asking for its investigation (it spends). New in 0.12.1 (see «Reports and the agents' gate»). |
| `supcoflow connected list` | The agents connected to the project, as the console's «Connected agents» lists them: who connected each one, how many keys are live, when it was last used and the host its notices go to. It only lists (see «Connected agents»). |
| `supcoflow gate status\|read\|pass\|deliver\|fail` | What an AGENT does with its own key (`scf_ag_…`): see its state, read a report assigned to it, ask for the pass, deliver the result or say it couldn't. New in 0.12.1 (see «Reports and the agents' gate»). |
| `supcoflow diagnose` | Free: how far the installation is (N of 7, or N of 8 when the engine also counts the chat's AI account) and whether a test would go in (including whether this machine can save the test request and the triage agent's AI account). |
| `supcoflow test` | The end-to-end test (see «Test the installation»). |
| `supcoflow describe --json` | The whole contract (commands, flags, key capabilities, codes) in one line of JSON. `supcoflow describe <command> --json` (for example `describe diagnose` or `describe repo connect`) describes only that command and the exit codes it uses: much shorter. |

`supcoflow --help` (or `supcoflow <command> --help`) shows the help with examples. The repo and project commands
take the repo from the folder's `origin`; `--repo owner/repo` picks it by hand.

### When the `origin` isn't a GitHub address

The terminal recognizes `origin` when its host is exactly `github.com` (`https://github.com/o/r`,
`git@github.com:o/r.git`, `ssh://git@github.com/o/r`). If yours is an SSH alias (`git@github-work:o/r.git`), it reads
your `~/.ssh/config` (and the files it includes with a simple `Include`) **as plain text**: it looks for the
`Host github-work` block and its `HostName`, and accepts the alias only if that is exactly `github.com` or
`ssh.github.com`. It **never runs `ssh`** or anything else, and it ignores `Match` blocks entirely (a `Match ... exec`
would run a program of yours): if the alias is only resolved by a `Match`, or the file can't be read with certainty
(an `Include` with variables, `~user` or `[ ]`, a `%h` in the name, a file it can't read, quotes it can't close), it doesn't guess. A `*` in an `Include` skips hidden files, like `ssh` does, and an `Include` under a `Host` or `Match` that doesn't apply adds nothing. With a port in the URL
(`ssh://git@alias:2222/o/r`) the port must be one GitHub serves over SSH (22, or 443 on `ssh.github.com`). When it can't
tell, or `origin` is simply another server, the error says so, suggests `--repo owner/repo` and tells you once, in your
own clone, which GitHub repo this is:

```bash
git remote add supcoflow https://github.com/owner/repo.git   # it's never fetched
```

A remote called `supcoflow` with those same strict forms ties the clone to that repo for every command. If `origin`
is a GitHub address (including an alias your configuration says is GitHub), `origin` wins. The error says the exact command to run. With `--repo owner/repo`, the commands
that read or write a file of the clone (`guide check`, `guide publish`, `install record`; `guide stale` takes no `--repo`: it reads the clone you stand in) only use this clone if it is
that repo; otherwise they exit 3 saying what the clone is, without asking the engine. (`project create --repo` keeps
creating or reusing the project; when this clone is not that repo it does so without reading or writing this clone's
`.supcoflow/proyecto.json`, and when it is that repo it reads and records the file as usual.)

### Is this repo the one for this account?

Every command that acts on the repo's project first checks what it can see, and exits 4 `contexto_incoherente` (with a
`motivo`) without touching anything when it doesn't add up:

- `proyecto_del_clon_distinto`: `.supcoflow/proyecto.json` notes a project your key doesn't see for this repo. Check
  which account you signed in with (`supcoflow whoami`), or review that old file.
- `archivo_del_clon_ilegible`: that file exists but can't be read or understood (its content is never printed).
- `dueno_distinto_del_login` (only when this repo has no project yet, in `project show` and `project create`; `show` stops the walk-through before `repo connect`): the repo's owner on GitHub isn't the GitHub login of your
  key. It is a *possible* mismatch. Most likely the browser's GitHub session is another account: close it (or use a
  private window), then `supcoflow logout` and `supcoflow login`. Less likely, you renamed your GitHub account (the engine compares GitHub's number, and a login can be renamed): sign in to the
  console with GitHub again. If your key comes from `SUPCOFLOW_TOKEN`, that variable wins over a new
  login, and the terminal doesn't touch it.
- `sin_github` (only when this repo has no project yet, in `project show` and `project create`): the account was signed in by email; connecting a repo needs GitHub.

A project that already exists is never blocked for belonging to another person of the team. This doesn't see a project
of the same repo in another team when the clone doesn't note it.

### From zero to a project

1. `supcoflow login`: you approve the code in the console.
2. `supcoflow repo connect`: you install the App on GitHub if needed and tap Confirm.
3. `supcoflow project create`: the project is created and `.supcoflow/proyecto.json` is left to commit.
4. `supcoflow project show`: to check how it ended up.

### Examples

```bash
# A person at the terminal
supcoflow login

# An assistant, without an interactive terminal: two steps
supcoflow login --start --json     # exits 5 with verification_uri_complete and user_code
supcoflow login --wait --json      # exits 5 until the person approves; 0 when they do

supcoflow repo connect --start --json   # exits 5 with the URL to confirm
supcoflow repo connect --wait --json    # exits 5 until someone confirms; 0 connected
supcoflow project create --json         # 4 if there is a different .supcoflow/proyecto.json (it doesn't overwrite)
supcoflow project create --install "pnpm i"
supcoflow project show --json

supcoflow whoami --json
supcoflow logout --dry-run         # what it would revoke, without revoking anything
```

## Configure

With the repo connected and its project created, the chat is configured without entering the console (the key
has to be a session key, not a read-only one). All of them take the repo from the `origin`, or `--repo
owner/repo`, and the ones that write accept `--dry-run`.

| Command | What it does |
|---|---|
| `supcoflow catalog` | What can be configured and with which values. |
| `supcoflow config` | The project's chat, sites, brand and data agreement. A project nobody set an agreement for is closed, and it says so. |
| `supcoflow chat on` / `chat off` | Turns the chat on or off (a guide is needed: publish the repo's with `supcoflow guide publish`, or generate and approve our agent's in the console's Guide screen). |
| `supcoflow chat brand --title "Help" --theme acento=#0a7` | Title, greeting and colors; whatever isn't named stays as it was. The `--theme` keys are the API's: `acento`, `fondo`, `texto`, `textoSuave`, `radio`, `fuente`. |
| `supcoflow chat logo --file logo.png` | Uploads the logo (.png, .jpg or .webp, up to 200 KB). |
| `supcoflow sites add\|remove --site https://app.example.com` | Sites the chat loads from. |
| `supcoflow data set --allow user_id,attribute:plan` | Data agreement: it limits what is saved and what the AI that investigates reads; it doesn't cover what the chat's AI sees while it talks. The values are `user_id`, `user_role`, `page_and_browser`, `screenshots`, `elements`, `email`, `attribute:<name>` or `nothing`. |
| `supcoflow policy set --mode save` | What the engine does with a problem that comes in through the chat: `investigate` (spends) or `save`. Saving only stops what the chat does automatically; a person can still ask for the investigation from the console, and it costs. |
| `supcoflow keys create --name ci --save-to ~/ci.key` | Read-only key for CI: the secret stays only in that file (0600, outside a repo), never in the output. |
| `supcoflow keys list` / `keys revoke --id cla_…` | List and revoke read-only keys. |

## The AI accounts of the agents

Each agent that thinks (the **chat** and the **triage agent**) runs on an AI account of yours: a key from AI Gateway (create it
[here](https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys)). The place to manage them is
the **Agents** tab of the project in the console; the terminal does the same, and a code assistant can look at the state.
The agent that writes the guide uses the triage agent's account.

| Command | What it does |
|---|---|
| `supcoflow agents show [--agent chat\|triage]` | The state of each account: `lista` (ready), `rechazada` (the provider rejects the key), `sin_saldo` (out of balance or the key's cap reached) or `falta` (missing), the provider, the last 4 characters of the key and when it was last checked. Exits 0 even if one is missing: it is a reading. |
| `supcoflow agents set-key --agent chat\|triage` | Sets the key, or **replaces** it (rotates it). The provider checks it for free; a rejected key is not saved. Only a team Owner can. |
| `supcoflow agents check --agent chat\|triage` | Asks the provider again whether the stored key works, without anyone pasting it: the way out of a `rechazada` or `sin_saldo` account once you fixed it at the provider. Exits 0 if ready, 4 if not. |
| `supcoflow agents remove --agent chat\|triage` | Deletes the key from Supcoflow. Only a team Owner can. |
| `supcoflow agents configure --agent chat --option standard --data-retention allow` | The chat's model, from the menu (`agile`, `standard`, `plus`; only the ones that passed our measurement can be chosen), and `deny` to use only providers that don't keep your data. The triage agent's model is approved in the Agents tab, not from the terminal (exit 4 `no_desde_la_terminal`); the chat's message caps (per project and per user) are also set only in the Agents tab. |

**The key is write-only.** Once it is set it can't be shown or edited, only replaced or removed, like a «Sensitive» variable.
That is why:

- **It never goes as an argument.** There is no `--key` flag (it would be `flag_desconocido`): a key in the command line stays
  in your shell history and in the list of processes, and if an assistant runs the command it lands in the assistant's context.
- **`supcoflow agents set-key --agent chat`** asks for it **without echo** in an interactive terminal: nothing you type or paste
  appears on the screen. If the terminal can't hide what you type, it doesn't ask (exit 4 `sin_eco`). It is meant for **you** to
  type: an assistant without a terminal gets exit 4 `sin_terminal` and has to tell you to run it yourself, in your own terminal (a shell that
  is not interactive, as the one some assistants give you, can't hide what you type: it exits 4 too), or to use the Agents tab.
- **`--from-env NAME`** reads it from the environment variable named `NAME`. It is meant for **CI** (the variable comes from the secret store). On your own machine prefer `set-key` without `--from-env`; if you do use a variable, load it without typing the key in a command, because `export AI_GATEWAY_API_KEY=…` would leave it in your shell history: `read -rs AI_GATEWAY_API_KEY && export AI_GATEWAY_API_KEY`. It takes the **name**, never the key:
  if what you pass looks like a key, it exits 3 `clave_como_nombre` without repeating it, and you should treat that key as exposed and create a new one.
  It is the way for CI. There is no stdin either.
- **It is never printed.** Not on the screen, not in `--json`, not on stderr, not in an error: every answer of the engine is reduced to fixed
  phrases and a short list of fields (provider, last 4, state, dates), and anything shaped like a key is covered. It is not
  written to any file of this machine either (no retry key: setting is idempotent in intention, and if the answer doesn't arrive you look
  with `agents show`).

```bash
supcoflow agents show --json
supcoflow agents set-key --agent chat                                       # you type the key; it isn't shown
supcoflow agents set-key --agent triage --from-env AI_GATEWAY_API_KEY --json   # CI
supcoflow agents check --agent chat
supcoflow agents configure --agent chat --option standard --data-retention allow
```

`diagnose` counts the chat's account as one more point of the installation («N of 8», `ia_del_chat`: without it the chat doesn't show
on your site) and shows the triage agent's apart, with the test (`ia_del_triaje`: without it a test doesn't run). The engine only reports them once AI accounts are
required: before that, `diagnose` says «N of 7» as always. `chat on` and `test` exit 4 `falta_ia_del_chat` / `falta_ia_del_triaje` when the account is missing.

## Reports and the agents' gate

**New in 0.12.1 (not in 0.12.0).** Two halves of the same door, with two different keys that never mix:

- **`reports`** is for a **person**: the reports of the repo's project, as the console's inbox shows them. It uses the key `supcoflow login`
  leaves (or a read-only key, to read).
- **`gate`** is for an **agent** (a code assistant or a bot connected to the project as its investigator): it uses the agent's own key,
  `scf_ag_…`, which is created, seen once and revoked **in the console** (not from the terminal). The project comes from the key, so
  `gate` has no `--repo`.

(`gate` and not `agents`: `supcoflow agents` is the AI account of the chat and the triage agent, a different thing.)

| Command | Key | What it does |
|---|---|---|
| `supcoflow reports list [--filter all\|needs-you\|in-progress\|with-issue\|saved] [--page n] [--per-page n]` | person | The reports, newest first, with their state (`issue created`, `waiting for your agent`, `your agent didn't answer`, `your agent reported a failure`…) and whether each **needs you**. It never carries a report's text: the engine doesn't send it (it is read in the console), and `titulo` is `null` for a report that came through the agents' gate, which keeps no text. |
| `supcoflow reports show --id rpt_…` | person | One report's journey: who investigates it, the events with their time, the issue, what comes next and the console link. `--full` adds the rounds of notices to a connected agent (with each attempt's answer, never its address) and the run. |
| `supcoflow reports investigate --id rpt_…` | person | Asks for the investigation, or, for a report a connected agent investigates and didn't answer in 2 hours, sends it the notice again. **It spends**: see below. |
| `supcoflow gate status` | agent | The agent's own state: whether it is active and is the project's investigator, who connected it, its last notice (when, attempts, the status it answered) and how many assigned reports it hasn't delivered. |
| `supcoflow gate read --id rpt_…` | agent | A report assigned to it: its state and how it ended (decision, intention, the publication and the issue). It has no text: the engine keeps the journey, not the content. |
| `supcoflow gate pass --id rpt_…` | agent | The **pass**: five minutes, one report, read-only, to read the content in the client's store. It is the one thing the terminal prints on purpose; send it in the `Authorization: Bearer <pass>` header to `contenido.url`, never in the URL. It comes with the project's data agreement, to apply **before** giving anything to the model. |
| `supcoflow gate deliver --id rpt_… --file result.json` | agent | Delivers the result (the contract's body, from a file): Supcoflow applies the agreement again and opens the issue **once**. |
| `supcoflow gate fail --id rpt_… --file failure.json` | agent | Says it couldn't work the report (`{ agente, motivo, costo? }`, a closed list of reasons, no free text): the report goes to «needs you» right away instead of waiting the 2 hours. |

```bash
supcoflow reports list --filter needs-you --json
supcoflow reports show --id rpt_0123456789abcdef
supcoflow reports investigate --id rpt_0123456789abcdef --json                     # sends nothing: shows the ceiling and the command to authorize it
supcoflow reports investigate --id rpt_0123456789abcdef --authorize-spend --ceiling 2 --json

export SUPCOFLOW_AGENT_KEY=…                                                      # the agent's key (see below)
supcoflow gate status --json
supcoflow gate read --id rpt_0123456789abcdef --json
supcoflow gate pass --id rpt_0123456789abcdef --json
supcoflow gate deliver --id rpt_0123456789abcdef --file result.json --json
supcoflow gate fail --id rpt_0123456789abcdef --file failure.json --json
```

`--json` is short by default; `--full` (on `reports list|show` and `gate read`) adds the rest. `supcoflow describe gate deliver --json` gives
the exact flags and exit codes of one command.

**`reports investigate` spends**, so it works like `test`: without `--authorize-spend` it sends **nothing** and exits 4
`falta_autorizacion` with the ceiling and the exact command to run once a person authorizes it; with `--authorize-spend` and `--ceiling`
(the number it showed) it asks, but only if the ceiling is still that number (otherwise exit 4 `techo_distinto`). It reads the report's
journey first, and if there is nothing to ask for from here it exits 4 `nada_que_pedir` without spending. The rule «one investigator per
project» is the engine's: a report a connected agent already worked, delivered or failed, or an older report in a project that now has a
connected investigator, are 409 and exit 4 with a fixed phrase. **Not here yet:** «open anyway» (opening the issue without investigating) and «change
the investigator»: they don't exist in the engine yet and will be their own commands.

### The agent's key

It works like the AI key of `agents set-key`: it never goes as an argument (there is no `--key`: it would be `flag_desconocido`, and the value isn't
repeated), never through stdin, and it is **not saved anywhere**: not the keychain, not the credentials file, not a log. It is read from, in this order:

1. the environment variable that **`--from-env NAME`** names (the **name**, never the key: a key passed there exits 3 `clave_como_nombre` without being repeated, and you should treat it as exposed and revoke it);
2. **`SUPCOFLOW_AGENT_KEY`**;
3. an interactive terminal, typed **without echo** (nothing you type or paste appears). Not with `--json`: like every command, with `--json` it asks nothing (the one exception is `agents set-key`).

Without any of them (an assistant with no terminal) it exits 2 `sin_clave_de_agente` and asks for nothing. It is **not** the key `login` leaves, and the two never
stand in for each other: what looks like a person's key exits 3 `es_una_clave_de_persona`, and `reports` never reads `SUPCOFLOW_AGENT_KEY`. It travels only in the
`Authorization` header of the one request, and it doesn't appear on the screen, in `--json`, on stderr or in an error (anything shaped like a key is covered, even if
the engine repeated it). A **401** (the key is revoked or invalid) exits 2, and a **403** (that key can't do that: a chat key delivering, a person's key at the gate)
exits 4, each with a fixed phrase, **one request**, and no other credential is tried.

### Delivering safely

`gate deliver` and `gate fail` send the file as it is, with an `Idempotency-Key` that is the **delivery id** (`ent_…`): the same on every retry. It
comes from the report and the file, so repeating the **same command** with the **same file** is always the same delivery (the engine answers 200 `repetido: true`
and never publishes twice) and a different file is a different delivery (the engine says the report already has one: an investigation has a single delivery, a result or a
failure). If a network error or a 5xx leaves you not knowing whether it arrived, repeat the same command or look with `gate read`. If the publication is `esperando_reenvio`, send
**exactly the same file** again. Engine errors say the contract's problem as `field:code` (`diagnostico.titulo:too_big`), never the values.

**Pending (not in the terminal):** registering an agent and its store address (`agentes_conectados.almacen_url`) is done in the console, and creating or revoking its keys too (the
console shows the key once). The terminal only **lists** the connected agents: `supcoflow connected list` (see «Connected agents»).

## Connected agents

**`supcoflow connected list`** lists the agents connected to the repo's project (the ones the console shows under «Connected agents»): the chat and the investigator. For each one: its name and type
(`chat` or `investigator`), whether it is active or retired, who connected it (the engine's id of that person, `usr_…`: not their login), how many of its keys are live, when a key was last used, when it was last notified (an
investigator), the **host** its notices go to (never the full address) and whether a signing-secret rotation is in progress. It uses the key `supcoflow login` leaves (a read-only key reads too). `--json`
prints `{ ok, proyecto, repo, total, activos, agentes: […] }`.

It **only lists**. An agent's key (`scf_ag_…`) is created, **shown once** and revoked in the console, by an Owner with a session: a terminal with a stolen key can't mint another door (that is the owner's decision D17, and it covers only creating, showing once and revoking keys). Today the command only lists; rotating the signing
secret and retiring an agent are also done in the console, and this isn't presented as a permanent rule. The command never shows a key, a signing secret or a full address. An agent's own key can't list (the engine answers 403 `clave_de_agente`, exit 4, and
the terminal tries no other credential); an agent works with `supcoflow gate`.

(`connected` and not `agents`: `supcoflow agents` is the AI account of the chat and the triage agent, a different thing.)

```bash
supcoflow connected list
supcoflow connected list --json
```

## The guide

The guide tells the chat what each screen of your product does. It lives in the repo, in
`.supcoflow/guide.md` (at the root), or in the folder `.supcoflow/knowledge/` (see «The guide as a folder», which
governs when it has `.md` documents). The flow, in this order:

1. `supcoflow guide check`: checks it against the engine without publishing anything (if it is badly formed it exits 3 with the line of each error).
2. `supcoflow guide publish`: uploads the file directly and it becomes the active guide. It also sends your clone's
   commit and branch (`git rev-parse HEAD`, if there is git and commits; otherwise it goes without a commit): they are
   declared by the terminal, not verified in GitHub, and are shown that way. It also sends the file it actually read.
   Repeating with the same file doesn't duplicate it.
3. Optional, `supcoflow guide publish --from-github`: it doesn't upload the file; it sends its fingerprint and the
   engine compares it with the main branch's on GitHub (verified commit). If it isn't pushed yet (or the branch has
   another one), it exits 5: push the guide to the main branch and run again.

**The old file name.** Until 0.7.0 the file was `.supcoflow/guia.md`. If `guide.md` doesn't exist and `guia.md` does,
the terminal reads `guia.md` and says so («rename it to `guide.md`»); it never renames or deletes your files. If both
exist, `guide.md` wins and the terminal says `guia.md` is ignored. If `guide.md` exists but can't be read, or is
badly formed, that is an error: it never falls back to the old one.

`supcoflow guide show` shows the active guide, the file it was read from and whether the branch is still up to date
(`al_dia` in the JSON); `supcoflow guide versions` lists the guide that governs now and the repo's publications;
`supcoflow guide use --source repo|agent` chooses which one is active when there is one from the repo and one from
our agent. All of them take the repo from the `origin` (or a `supcoflow` remote, see above), or `--repo owner/repo`
(with `check` and `publish`, if this clone isn't that repo it exits 3 `falta_guia` saying what the clone is: the guide
is read from the file); `check`, `publish` and `use` accept `--dry-run`; `--from-github` is only for `publish`.

### The guide as a folder: `.supcoflow/knowledge/`

Instead of one file, the guide can be a folder with one `.md` document per area of the product. Every `.md` directly
inside `.supcoflow/knowledge/` is a document, and the whole folder at one commit is **one version** of the guide: the
engine joins their sections, in file-name order, into the same shape a single file gives, so the chat reads the same
thing. Each document uses the labels of the format below and may open with a header:

```markdown
---
title: Billing
summary: Invoices, payments and refunds.
sources:                      ← globs of the code this document explains (what `guide stale` crosses with a change)
  - app/billing/**
  - src/billing/**
---
## Invoices
What it's for: See and pay the month's invoices.
What users can do: Download the PDF and pay by card.
```

The header allows only `title` (≤ 120 characters), `summary` (≤ 600) and `sources` (≤ 50 entries of ≤ 200; in a block
list, in one line `sources: [a/**, "b/**"]` or as a single value). A misspelled key (`source:`) is an error with its
line, never ignored.

- **Precedence.** If the folder has at least one `.md`, it governs: `guide.md` and `guia.md` are ignored (the terminal
  says so). Without the folder, or with a folder with no `.md`, everything works as before with `guide.md`.
- **Which files.** Only `.md` files directly inside the folder (not `.MD`, `.txt` or subfolders). A `.md` whose name
  isn't valid (more than 200 characters, a `/`, `\` or a control character) is **rejected by name**: it is never
  skipped and it never makes the terminal fall back to `guide.md`. A `.md` that is a symlink is refused too.
- **The limits count for the whole folder:** 64 KB and 60 sections in total (and at most 60 documents), not per document.
- `guide check` prints a problem per document (`documento` in each `errores` item, and «billing.md, line 4: …» in the
  text). It also **warns, without failing** (exit 0, `nombres_repetidos` in the JSON), when a section name is repeated
  (across documents or within one), comparing without case or accents like the chat's search does: that search takes
  only the first three matches of a name, so give each section its own name.
- `guide publish` uploads the documents as one version. With `--from-github` it sends the fingerprint of the whole set
  (names and contents); the terminal and the engine compute it the same way, byte for byte, so it matches the commit on
  the main branch when the folder is pushed.

The format of `.supcoflow/guide.md`:

```markdown
# My App guide              ← optional; ignored

## Invoices                 ← one section per screen or function (1 to 60). Name: 1–120 characters
What it's for: See and pay the month's invoices.                 ← required, 1–600
What users can do: Download the PDF, pay by card and see the    ← required, 1–600; it can continue
history.                                                            on the lines below
Common problems:                                                ← optional; up to 10, each 1–300
- The Pay button does nothing with debit cards.
- The PDF comes out blank in Safari.
Where: /invoices                                                ← optional; the page's path, starts with /
```

- Labels are recognized at the start of the line, ignoring case. The Spanish labels of 0.7.0 (`Para qué sirve:`,
  `Qué puede hacer el usuario:`, `Problemas comunes:`) are still accepted. A line that isn't a label continues the
  previous field (joined with a space).
- Text before the first `## ` that isn't the `# ` title → error. A repeated label in a section → error. A line with
  `<` or `>` → error. More than 64 KB → `guia_muy_grande`.

### Keep the folder up to date: `guide stale`

```bash
supcoflow guide stale --base origin/main
```

It answers one question: «did this change touch code that a document explains, without touching that document?». It
uses no AI, makes no engine call and needs no sign-in: it only reads git and the clone. It diffs the merge base with
`--base` against what is on disk now (committed, staged and untracked files, so an assistant can run it before the
commit too) and crosses the changed files with the `sources` of each document's header. It also reads the map at the
merge base, so deleting a document (or removing a pattern from its `sources`) in the same change doesn't hide the code it
covered. A pattern with no wildcard
(`app/billing`) covers that file or everything inside that folder; `*` and `?` don't cross a `/`, `**` does, and
`{a,b}` and `[abc]` work.

Each warning says what to do, and the JSON gives them apart with a `tipo`:

| `tipo` | It means |
|---|---|
| `documento_sin_tocar` | You changed code a document's `sources` cover and didn't change that document (it also says which documents you did change). A deleted or moved file counts as a change. |
| `cambio_cosmetico` | The document changed only in whitespace, which doesn't update what it says. |
| `cobertura_quitada` | You deleted a document or removed a pattern from its `sources` (the map at the base had it), and this change touches code it covered that no document covers now. |
| `fuente_sin_archivos` | A `sources` pattern matches no file in the repo: the code was moved or deleted. Point it where it lives now. |
| `mapa_vacio` | There are no documents, or none declares `sources`: nothing to compare against. |
| `mapa_roto` | A header (or the folder) can't be read: the line and the reason come with it. |
| `no_se_pudo_comparar` | The base isn't in this clone, or the clone is shallow (it suggests `fetch-depth: 0`), or git couldn't list the repo's files (`motivo: git_no_pudo_listar`). It says it **could not compare** or **could not complete the check**, keeps what it did compute, and never says «Nothing to warn» when it couldn't look. |

New files that no `sources` covers come apart as `notas` (`fuera_del_mapa`): they are information (a test file doesn't
need a document), they are in `notas` and not in `avisos`, and they never fail `--strict`. If users can see them, add
their path to the `sources` of the document that explains them.

**It exits 0 even with warnings** (it only warns). With `--strict` it exits 4 `guia_desactualizada` if there is any
warning, including `no_se_pudo_comparar`. `comparado` is true only when the whole check completed (the diff against the base and the list of the repo's files). `--json` prints `{ ok, comparado, base, base_commit, documentos, cambiados,
cubiertos, sin_cubrir, avisos, notas }`.

What it can't do: it checks what was touched, not whether the text is true or enough. A document edited with a wrong
sentence stays green. It reports what the map covers; reading the change is still somebody's job.

#### In CI (GitHub Actions)

The checkout must bring the whole history: with the default shallow copy the base isn't there and the detector can't
compare (it says so instead of staying quiet).

```yaml
# .github/workflows/guide.yml
name: guide
on:
  pull_request:
  push:
    branches: [main]
    paths: [".supcoflow/knowledge/**"]

jobs:
  stale:                                   # warns on the PR; add --strict to make it fail
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0                   # without this the base isn't in the clone
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: npx supcoflow@0.12.1 guide stale --base origin/${{ github.base_ref }}

  publish:                                 # only for a project of your own (it uses a personal key)
    if: github.event_name == 'push'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: npx supcoflow@0.12.1 guide publish --from-github --json
        env:
          SUPCOFLOW_TOKEN: ${{ secrets.SUPCOFLOW_TOKEN }}
```

`publish --from-github` sends the fingerprint of the folder at the merge commit and the engine compares it with the
main branch's. If another merge landed in between, the older run exits 5 `guia_distinta`: re-run it. The key is a
personal key: use it in CI only in a project of your own.

## Put the chat in the app

`supcoflow widget` shows what to paste, built by the engine with your project's ids (don't copy them by hand: a
wrongly copied id leaves the chat invisible without any error). It writes no files of the app:

1. The package with its exact version (`npm i @supcoflow/chat@… --save-exact`, or the same with your package manager).
2. **Next.js (App Router):** a wrapper file at the path the engine suggests (`nextjs.archivo_sugerido`, today
   `app/_supcoflow/support-chat.tsx`; if the app uses `src/app`, inside `src/app`), with the content as is. If the
   chat is already installed under an earlier name (`nextjs.archivos_anteriores`, for example
   `app/_supcoflow/chat-de-soporte.tsx`), update that file in place instead of creating a second one. The wrapper is
   needed because the chat component uses React hooks and doesn't ship `"use client"`, and a `layout.tsx` is a server
   component by default: importing it directly there doesn't work.
3. Use the wrapper in the layout that covers the screens where your users get stuck.
4. If the app has a Content Security Policy (CSP) with `connect-src`, add the chat's origin to it, keeping what it
   already has (a second `connect-src` is ignored).

The `<script>` line it also shows is available but not tested in a real app, and is not for Next.js.
`supcoflow widget --json` returns the engine's object as is.

### Your own interface (the app builds the chat)

Supcoflow doesn't have to be the one that draws the chat. When the engine also describes the app's **own interface**
(`interfaz_propia` in `widget --json`; `Own interface` in the text), the code assistant builds the chat with the
app's own components, icons and styles, and Supcoflow only says what to install and which contract the interface
must fulfil. **There is no code to paste** in this form:

| Field (`interfaz_propia`) | What it is |
|---|---|
| `estado` | `disponible`, or `sin_publicar` when the package version isn't on npm yet. With `sin_publicar` the text doesn't offer the path (it would be an `npm i` that fails): it says «not published yet; use the widget». The JSON still carries everything. |
| `paquete`, `version`, `instalar` | The package and its exact version, and the install command. |
| `tenant_id`, `project_id`, `backend_url`, `opciones_del_nucleo` | The ids and the backend, as the engine has them: don't copy them by hand. |
| `csp` | The Content Security Policy line to add to `connect-src`. |
| `contrato` (`version`, `archivo`, `documento`) | The presentation contract the interface has to follow: its version, and where the installed package carries it (`contract.json` and `docs/presentation-contract.md`, paths relative to the folder where `npm i` was run), so it can be read offline. |
| `entradas`, `documentos` | The package entry points (`@supcoflow/chat/core`, `/react`, `/testing`, `/testing/server`) and the docs inside the package. Names and paths, not code. |

The field is additive: an engine that doesn't send it (production, until the engine's T8 ships) gives exactly the
object it always gave, and the terminal adds nothing. If the engine sends `interfaz_propia` halfway (a field missing,
an `estado` it doesn't know, a `contrato.version` that isn't a semver, a path outside the package), the terminal ignores
that whole part, says so on stderr and shows the widget as always: it never shows half of it, and an optional block never
takes the widget down. Anything else inside `interfaz_propia` that the terminal doesn't know is not passed on.

Then, `supcoflow install record --skill <version> [--app <folder>] [--shape widget|own-interface] [--file <path>]…` leaves in
`.supcoflow/instalacion.json` (to commit) which versions it ended up with: the skill, the terminal, the chat declared
and installed, the project configuration and, from version 3 (0.9.0), what the installation is:

- `forma`: `"widget"` or `"interfaz_propia"` (`--shape widget` / `--shape own-interface`), or `null` if not said.
- `archivos`: the files the chat lives in, relative to the repo root (no `..`, not absolute, not a symlink, up to 20).
  `--file` can be repeated, in order, and replaces the whole list; the wrapper of the widget is one file, an own
  interface usually several.
- `contrato`: the version of the presentation contract the **installed** package carries (its `contract.json`, found the
  same way as its `package.json`: the closest `node_modules` going up to the repo root, never outside the repo), or `null`
  if the package has none. A `contract.json` that is there but has no version is an error (`paquete_ilegible`).

Running it again without `--shape` or `--file` keeps the form and the files already recorded; changing `--shape` without
`--file` leaves `archivos` empty (the wrapper of the widget isn't the own interface, and the other way round). Versions 1 and
2 are read without error and as a widget, the only form there was: a version 2 `archivo` is read as `archivos: [archivo]`
(and rewritten as version 3). A file of version 4 or more (written by a newer supcoflow) is never rewritten: `install record`
exits 4 `escrito_por_una_terminal_mas_nueva` and `diagnose` says to update supcoflow. The JSON of the command keeps `archivo` (the first file) for the skills before 0.9.0 and adds
`archivos`, `forma` and `contrato`. It never contains a secret or a date; repeating it without changes doesn't touch it,
and if the file has uncommitted changes it exits 4 and doesn't overwrite it.

**Point 7 of `diagnose` (`interfaz`).** It is local and only reads. If `.supcoflow/instalacion.json` records an own
interface, it checks that every recorded file is still there, that a contract is recorded and that it isn't older than the
one the project declares today (`interfaz_propia.contrato.version`, asked from the engine; if that can't be asked, or the
engine doesn't send it, nothing is compared). Only a new **major** version fails the point (a new requirement comes only with
a major one): then it says to run the skill again and check that the interface still conforms. A newer minor or patch only
adds optional points: the point stays ok and says so. To see that a recorded file is still there it doesn't read it. With no
own interface recorded (no file, the widget, or nothing said) the point is ok («Not applicable»). It is advice: when it
fails it lowers the «N of 7», it is marked `aviso: true` in the JSON, and it doesn't stop a test.

## Test the installation

With the chat in place, two commands say whether a problem that comes in through the chat reaches an issue. Both take
the repo from the `origin`, or `--repo owner/repo`.

| Command | What it does |
|---|---|
| `supcoflow diagnose` | Free and writes nothing. It prints «Checked sign-in, repo, GitHub App, allowed sites, chat, guide and interface: N of 7, at no cost.» and, apart, «Ready for a test: yes / no, because …» with the policy, the ceiling and open tests. Exits 0 if everything is ready, 4 if something needs fixing (with each point). `--json` is a short summary by default: `{ ok, listo, proyecto, instalacion: { ok, total }, faltan: [{ punto, mensaje, aviso?, siguiente }], siguiente, detalle }` (`faltan` is only what is missing, each item with its own fix in `siguiente`; the top-level `siguiente` is `supcoflow test --json` when `listo` is true, even if something is still missing such as advice (`aviso: true`), and otherwise the fix for the first point that stops a test, in words when it needs data the terminal doesn't have; `detalle` is `supcoflow diagnose --full --json`; it and every command in `siguiente` keep `--repo` when given); with `--full` it gives the whole detail: `instalacion: { ok, total: 7 \| 8, puntos }`, `prueba: { listo, puntos }`, `puntos`, `maquina`, `intento_pendiente`, the ceiling and balances, plus `siguiente`. The seventh point, `interfaz`, is explained in «Put the chat in the app»; the AI accounts, in «The AI accounts of the agents». |
| `supcoflow test` | Without `--authorize-spend` it sends nothing: it exits 4 with the test's ceiling and the policy, and the exact command to launch it. It also says, before you authorize anything, whether this machine can save the test request (`maquina: { ok, impedimentos }`) and any request still waiting for confirmation (`intento_pendiente: { techo_usd, politica }`). `--json` is a short summary by default: `{ ok, error, message, proyecto, listo, politica, techo_usd, prueba_abierta, maquina: { ok }, intento_pendiente, siguiente, detalle }` (`listo` means what it means in `diagnose`: the engine says a test would go in and this machine can save the request; with `--full`, `listo` stays the engine's, as before. `siguiente`: fix this machine first; or, when the engine's `listo` is false, run `diagnose` and fix what it says; or else ask the person for the spend and the command to launch it, or, when a request is waiting for confirmation, the command that recovers it. `detalle` and every command it suggests keep `--repo` when given). `supcoflow test --full --json` gives the whole detail: `puntos`, `saldo_usd`, `tope_usd`, `comprometido_usd` and `maquina: { ok, impedimentos }`. |
| `supcoflow test --authorize-spend --ceiling 2 --expect-policy investigate` | Requests the test: the problem comes in through the same door as the chat and runs an investigation that **spends** up to the ceiling you authorize (with the `save` policy it goes as far as the saved case and doesn't spend). Exits 5 with the id. `--message "…"` uses your own text. |
| `supcoflow test --wait` | Follows the last test up to 90 s: 5 while it runs (call it again), 0 with the issue, 4 if it needs a look in the console (it brings the link). The charge is shown as it is: `pendiente` right at the close, never 0. `--test-id prb_…` follows another one. |
| `supcoflow test --dry-run --authorize-spend --ceiling 2 --expect-policy investigate` | What it would do (project, ceiling, policy), without requesting anything. Its `--json` is short too; `--full` adds the whole detail. |

`--ceiling` is the number you were shown and `--expect-policy` the policy you were offered: both travel in the request
and the terminal doesn't re-read anything to choose them. If the ceiling or the policy changed in the meantime, it
exits 4 `techo_distinto` / `politica_distinta` with the new values and doesn't retry: ask again. The old
`probar --autorizo-gasto` alias also needs `--ceiling` now (an alias can't widen what you authorized); if you need the
old behavior, use supcoflow 0.7.0.

If the engine's answer doesn't arrive, the request stays saved on this machine (outside the repo, next to the
credentials): repeating the same `supcoflow test --authorize-spend …` picks up **the same** test instead of
requesting another. While a request is unconfirmed, another `--message`, `--ceiling` or `--expect-policy` exits 4
`intento_pendiente`. The test goes with the personal key of `supcoflow login`; a read-only key can't request it. One
open test per project: another one exits 4 `prueba_en_curso` with the id of the open one. A test's issue stays open and
is marked as a test.

**If your home folder is a git repo.** The request is saved in `~/.config/supcoflow/pruebas.json` (it carries the
ceiling, the policy and, if you passed one, your `--message`). That is allowed inside a repo only when git itself says
it ignores the file and doesn't track it: the first time, the terminal creates a `.gitignore` containing `*` in that
folder (only if there isn't one; it never edits yours), and then asks git (`git check-ignore`) about the file and its
`.tmp`, for every repo that contains the written or the real path. A file that is already tracked or added to the index
is refused with the exact `git rm --cached …` to run (the terminal never runs it or deletes anything of yours), and so
is a missing or failing git. When git is what refuses (not for permissions or broken links), the message also names a folder outside any git repo to
use instead, as a command you can paste: `XDG_CONFIG_HOME=/Users/Shared/supcoflow-501 supcoflow diagnose`. It is always a
folder that **persists** and is **private** to you, never a temporary one (the saved request is what lets a repeat resume
the same test instead of asking for another, and a cleaned temp folder would lose it). On macOS that is
`/Users/Shared/supcoflow-<uid>` (the terminal creates it with `0700` when it saves); on Linux there is no such place
outside your home that you can write without being root, so nothing is suggested and you keep the `git rm --cached …`
advice or point `XDG_CONFIG_HOME` at a folder you choose. The suggested path is the real destination
(`<folder>/supcoflow`, where the files go), is checked by its real path too, and is never under the same repo. Because a
shared folder lets other users create names in it, before **every** read or write there (credentials, `pruebas.json`,
`idempotencia.json`) the terminal checks that the folder under it is yours, with `0700`, not a link someone else made and
not writable by others (also along the real path of a link of yours), the top-most shared folder above it is sticky, and the per-user folder under it is yours alone; if not, it reads and writes nothing (`diagnose` shows
`carpeta_compartida_insegura` before you authorize; `test` exits 1 `prueba_no_guardada`). Keep the same `XDG_CONFIG_HOME` on the
commands that follow (`test --wait` too); it also moves the credentials file, so your sign-in must come from the
keychain or `SUPCOFLOW_TOKEN`. The git rules apply equally to every write or delete of `idempotencia.json`. `diagnose` and `test`
check all this (and permissions, broken links and unreadable files) **before** you authorize, without writing
anything: «no obstacle found» is a check, not a promise that the disk won't fill up later. The credentials don't use
this exception: inside a repo they are still refused.

## With an assistant

If you use a code assistant such as Claude Code, the Supcoflow skill does the whole path for you: session, project,
configuration, guide, the chat in the app and the summary.

```bash
npx skills add supcoflow/skills
```

And in the assistant: `/supcoflow go`. It always asks you about your users' data and what happens with each problem;
it doesn't push anything to GitHub.

## The contract

Made to be read by a program, not only by a person:

- **`--json`**: the result goes out on stdout as **one line** of JSON; warnings go to stderr. Errors too:
  `{"ok":false,"error":"…","message":"…"}`, with their exit code. The `error` codes are stable identifiers (some are in
  Spanish, like `falta_guia`); the `message` of the engine's answers is printed as it arrives.
- **No questions without an interactive terminal** (or with `--json`): if something is missing, it exits 3 saying which
  flag to use. `supcoflow login` without a terminal exits 3 and points you to the two-step path.
- **The browser opens by itself, only where a person has to act** (not in the published 0.11.0: this and `--no-browser` /
  `SUPCOFLOW_NO_BROWSER` arrive in 0.11.1): `login` (the approval page) and `repo connect` (the
  link to install the GitHub App and confirm the connection), in their first step (`--start`, or the whole command at a
  terminal), never while polling with `--wait`. It uses `open` (macOS), `xdg-open` (Linux) or `cmd /c start` (Windows),
  never through a shell string, and only for `https` links (or `http` against `localhost`). If it can't open (no display,
  SSH, a container, CI), or you pass **`--no-browser`** or set **`SUPCOFLOW_NO_BROWSER=1`**, nothing opens and the link
  and the code are shown as always. With `--json`, the `--start` result adds `navegador_abierto: true|false`; every
  other field stays.
- **`--dry-run`** wherever it can be simulated (`login`, `login --start`, `logout`, `repo connect --start`,
  `project create`, `guide check`, `guide publish`, `guide use`, `install record`, `test`, `reports investigate`, `gate pass`, `gate deliver`, `gate fail`; `guide stale` only reads, so it has none). `login --wait --dry-run`
  exits 3: polling consumes the code and there is no way to simulate it.

| Code | It means |
|---|---|
| 0 | ok |
| 1 | unexpected |
| 2 | login needed |
| 3 | invalid input |
| 4 | a person is needed |
| 5 | waiting for a person: call again |
| 6 | limit reached |

## Where the key is kept

- In the **system keychain** (Keychain on macOS, Secret Service with `secret-tool` on Linux).
- If there is no keychain, in `~/.config/supcoflow/credenciales.json` (or `$XDG_CONFIG_HOME/supcoflow/…`) with `0600`
  permissions, and the terminal warns you.
- **Never inside a git repo**: if that file would land inside one (a `HOME` that is a dotfiles repo, for example), it
  saves nothing and asks you to use the keychain or `SUPCOFLOW_TOKEN`. (The test request and the idempotency key are
  the only things with an exception: see «Test the installation».)
- **`SUPCOFLOW_TOKEN`** takes priority over what is saved: it is for CI and the cloud.
- The key never appears in a log or in a `--json` output.
- An **agent's key** (`scf_ag_…`, for `gate`) is not kept here: it comes from the environment or is typed without echo each time (see «Reports and the agents' gate»).
- `project create` keeps its idempotency key (it isn't a secret: it only avoids creating twice if the answer is lost)
  in `idempotencia.json`, next to the credentials and with the same permissions. Inside a repo it is saved only if git
  ignores it and doesn't track it; otherwise the terminal says so and goes on without saving it.

When you sign in again, the previous key is revoked only after the new one is saved; if it couldn't be revoked, it is
noted down and retried on the next `login` or `logout`.

## The API is fixed

The terminal always talks to `https://app.supcoflow.dev`. No file in the repo can change that, so cloning someone
else's repo and running `supcoflow` doesn't send your key to another server. For development, only the
`SUPCOFLOW_API_URL` environment variable moves it (`https`, or `http` against `localhost`), and what is saved stays
tied to the API that issued it: a key from a local engine never travels to production.

## License

MIT. See [LICENSE](LICENSE).

**Name and logo.** The code is MIT-licensed. The name «Supcoflow» and its logo are not part of the license: you can fork and change the code, but a modified version must not be called Supcoflow or look like it comes from Supcoflow. Saying your project «works with Supcoflow» is fine.
