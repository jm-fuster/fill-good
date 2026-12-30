<p align="center">
  <img src="public/brand/fillgood-logo.svg" alt="" width="72" height="72">
</p>

<h1 align="center">Fill Good</h1>

<p align="center">
  Buy just what you need, save more<br>
  <a href="https://fillgood.jorgemolinafuster.com"><strong>Open the app</strong></a> (in Spanish)<br>
  <a href="README.es.md">Leer en español</a>
</p>

Fill Good is an installable web app for running a home with the people you live
with: what's in the pantry and when it goes bad, what's missing from the shopping
list, what each thing cost at each supermarket and what you're eating this week. A
photo of the receipt on your way out of the store updates the pantry and the price
history in one go.

It has been live since July 2026. The interface is only in Spanish. Sign-up is
closed for now, but you can try
[the shopping list](https://fillgood.jorgemolinafuster.com/lista-sin-cuenta)
without an account.

**Who did what.** I'm [Jorge Molina Fuster](https://jorgemolinafuster.com), a
product designer. I decided what to build, what to change and what to take out, and
I corrected the screens by using them on my phone. Claude Code wrote the code and
made the product drawings, which is why almost every commit carries both signatures.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/capturas/escritorio-oscuro.png">
  <img src="docs/capturas/escritorio-claro.png" alt="Fill Good's landing page on desktop: a measuring jug with the headline “Compra lo justo, ahorra más” (buy just what you need, save more) and six products you can tap; with two already in the cart, the liquid reaches the 2 mark">
</picture>

## What it does

- **Today.** The app opens here: what's for dinner, what to use up soon and what's
  left to buy, each answered in one tap. If nothing is planned, it suggests dishes
  from what's at home.
- **Receipts.** You take a photo of the receipt (or upload the PDF, or share it from
  another app) and Gemini turns it into products with quantities and prices. You
  check it, confirm it, and it goes into the pantry and the price history. The names
  you correct are remembered for the next receipt.
- **Pantry.** The color of each product tells you what's urgent, and for fresh food
  with no date the app works out how long it usually keeps from the day you bought
  it. If you turn on notifications, it tells you in the morning what to use up. Once
  a week it asks about eight products at most that nobody has touched in a while,
  because outside of receipts and cooking mode nobody logs the yogurt they eat.
- **What you can cook.** From what's in the pantry, it says which dishes are ready
  to make and which are one ingredient short, with no AI. In a brand-new home, the
  count goes up as you check off what's in your kitchen.
- **Shopping list.** The whole household shares it, and changes reach every phone
  right away. It has a shopping mode and suggests what's running out. You can type
  “milk, bread and eggs” in one go or paste a list someone sent you, and if whoever
  is going to the store doesn't have the app, you send it over WhatsApp. It also
  works without an account: it's saved in the browser, sorted by aisle, opens
  offline and, when you create your home, becomes the home's list.
- **Prices.** Every purchase stays in the product's history, store by store, and the
  app points out where it's cheapest. The profile shows the month's spending against
  the budget, and on the 1st a notification takes you to the summary of the month
  that just closed.
- **Weekly menu.** Gemini puts it together from the household's recipes, what's in
  the pantry and what's already on the list, and it follows rules like “lentils at
  least once a week.” The app works out what the week costs, warns you if a dish has
  something that home doesn't eat and adds what's missing to the list.
- **Recipes.** You write them, paste them whole or bring them in from another site
  with just the link, with no AI. Each one shows what's at home, what's missing and
  which allergens its ingredients have, and you can put it on a day of the menu from
  there. There's a cooking mode, step by step, with timers taken from the text itself,
  and at the end it suggests what to take out of the pantry. The AI fills in any
  missing quantities and steps.
- **More than one person.** You share a home with a link, and one person can be in
  several.
- **Alexa.** “Alexa, tell my pantry to take away two yogurts” (in Spanish). For now it
  only works on my own speakers, because the skill is in development mode.
- **Privacy.** The app asks for permission before sending anything to Gemini. It uses
  the free tier and, for people in the European Economic Area, Google's terms
  rule out using what it receives to improve its products. Metadata, location included,
  is stripped from photos first. You can export your data, and you can delete your
  account from the settings.

## The design

The name is taken literally: every product is a container, and the liquid says how
much is left. Three rules come from that.

- **The drawing is the amount.** Full is the most there has been since the last
  shopping trip, so you know how much is left before you read anything. Under it,
  words say it for anyone who can't see it.
- **Color only warns.** Yellow while there's no rush, orange if you should use it
  soon and red if it's past its date. There's no color per category: with red fruit
  and green vegetables, the yogurt that expires tomorrow wouldn't stand out.
- **Using something is one tap.** Making the drawing go down bit by bit took three
  taps per carton. A nicer drawing isn't worth two extra taps.

Everything is shaped like a glass, almost straight at the top and round at the
bottom, and the 208 drawings were made for the app.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/capturas/movil-oscuro.png">
  <img src="docs/capturas/movil-claro.png" alt="Three screens of the landing page on a phone: the headline with the products on the list, the drawing of an oil bottle emptying next to what's about to expire, and the price history of olive oil">
</picture>

<sub>Screenshots of the public landing page, with sample data. Except for the shopping list, the rest of the app needs an account.</sub>

The design system was there on day one, before any feature: colors named for what they
mean and not for how they look, two themes, 44 px buttons and AA contrast. The live
sample is at `/styleguide` when you run the app locally, and the rules are at the top
of [AGENTS.md](AGENTS.md).

## Stack

- Next.js 16 with the App Router, Server Components and Server Actions, on React 19
  and TypeScript.
- Tailwind CSS 4 and shadcn/ui, with semantic tokens for both themes.
- Supabase: Postgres with Row Level Security per household, and Realtime for the
  list, the pantry and the menu.
- Clerk for authentication, connected to Supabase through its native integration:
  the RLS policies evaluate Clerk's own token.
- Vercel AI SDK with Gemini on the free tier: 3.5 Flash-Lite for receipts and menus,
  Helium for recipes (Flash-Lite steps in if it fails or takes more than 25 s). The
  model for each task can be changed with an environment variable.
- Serwist for the PWA (installing it, the shopping list offline and sharing receipts
  from other apps) and Web Push for notifications.
- Vercel and Supabase in Frankfurt, with Vercel Cron for the expiry alerts and the
  monthly summary.

Reads go through Server Components and writes through Server Actions, except the
shopping list's, which have to survive without signal, and whatever the AI writes,
which takes up to a minute. Every query to a table with a `household_id` also filters
by the active home: RLS only checks that you're a member, and someone in two homes
would see the rows of both mixed together.

## A few technical decisions

**The calendar is Spain's, wherever the code runs.** The server is on UTC and the
phone is in Madrid. While each one read its own clock, between midnight and 2 a.m.
the screens contradicted each other: the interface offered “We cooked it” and the
action answered that the day hadn't happened yet. Now every date comes from
`src/lib/dates.ts`, and `npm run check:fechas` tests it in UTC, Madrid and New York,
because on a laptop in Spain the bug doesn't exist. Breaking the function on purpose
gives 0 failures in Madrid and 11 in UTC.

**An `export type` took down all the AI in production.** In a `"use server"` module,
Next.js treats every export as an action, and an `export type { X };` with no `from`
points to something TypeScript has already erased. The module dies when it's
evaluated and takes every action on the pages that import it with it. `tsc`, the
linter and `next build` were all fine with it, because the module isn't evaluated
until someone presses a button. `npm run check:acciones` has been in CI ever since.

**The shopping list belongs to the client.** With two people changing it at once,
reloading the route on every change made it stutter and brought things back, like the
late server response that returned what you had just taken off. The server sends
one-row changes, full snapshots are merged with the rules in `list-sync.ts`, and
`npm run check:lista` replays the races that used to break the list.

**And it works without signal.** In a supermarket the network comes and goes, and
every tap that failed unchecked what you had just picked up. Now it's saved on the
phone and sent when possible. Offline there's no way to know whether something
arrived, so sending it again can't change anything: it sends “quantity 3” and not
“add 1,” and the phone sets the id of each new row. It goes through its own route and
not through Server Actions, because Next queues those and one that doesn't answer
holds up the rest.

**Locking your phone doesn't ruin what the AI is doing.** Reading a receipt or
putting a week together can take a minute. Turning off the screen was enough for the
app to say it couldn't read a receipt the server was about to finish, and anyone who
tried again ended up with it twice. Now the phone sets the id and, if the connection
drops, it keeps asking for it until it's there. You can use the app in the meantime.

**A model change is measured before it's made.** `npm run compare:menu` generates
real weeks with several models, using the same prompt and the production schema, and
scores them with the repo's own code, with no model judging another. In August 2026,
Gemini 3.6 Flash tied with 3.5 on everything that could be counted, but it took 35 to
105 seconds per menu against 31–38, and the Server Action cuts off at 60. It stayed on
3.5. Three prompt bugs turned up along the way, two of them hidden by a silent
fallback. In December Google redirected 3.5 Flash to 3.6 and most menus stopped
arriving in time; measured again, 3.5 Flash-Lite delivered five out of five.

**The name on a receipt line is the key that identifies the product.** With the weight
and the price inside it, 119 of the 125 names one household had taught the app could
never match again. `src/lib/receipt-label.ts` trims what the scale adds and keeps the
size in the commercial name (`ESPIRALES 500G` stays, `0,990 kg x 2,29 €/kg` goes), and
`npm run check:rotulos` pins it down with real lines from Mercadona, Alipende and
receipts in Catalan.

[AGENTS.md](AGENTS.md) explains these and the rest of the rules, with the bugs that
led to them. It's in Spanish, like the rest of the documentation.

## Quality

Every push to `main` and every pull request goes through three CI jobs: linting and
types, rule checks, and a production build with a bundle budget.

The linter runs `jsx-a11y` in strict mode and doesn't allow a single warning, so an
accessibility regression breaks CI. What a linter can't see of WCAG 2.2 AA (focus, real
contrast in both themes, 44 px touch targets) is checked by hand.

The `check:*` scripts run the repo's TypeScript with Supabase and Clerk faked, with no
database or credentials, and take seconds. Each one defends a rule that neither the
compiler nor the linter can see.

<details>
<summary>The checks, one by one</summary>

| Check | What it defends |
| --- | --- |
| `check:fechas` | Spain's calendar, run in three time zones |
| `check:lista` | The shared list against late responses, crossed changes and patchy signal, how it reads what you type or paste, and the text it's sent with over WhatsApp |
| `check:sin-cuenta` | The list of someone without an account: that nothing is lost when it's saved or handed over to a home, and that it opens offline |
| `check:sesion` | What Clerk gets asked: when the data already in the token is good enough, that the token is renewed if the AI outlasts it, and that creating an account, or leaving your email on the waitlist, is only offered when it's possible |
| `check:atras` | The phone's back button: that it closes an open panel without leaving the screen, that it never does nothing, and that it doesn't bring back the screen you just left or a form you already saved |
| `check:refresco` | When a pantry or menu screen is fetched again: when the other person changes something and when you come back to the app, and never with a panel open, a finger on the screen or in a loop |
| `check:borradores` | What you leave unsaved in a recipe or while correcting a receipt: that it comes back whole, only where you left it, and goes away when you save it, discard it or sign out |
| `check:guardas` | Real Server Actions: they don't overwrite what's already cooked or report a write that touched nothing; saving the same thing twice doesn't duplicate it, what's bought today doesn't inherit the date of what ran out, and each thing goes back where it's kept; fresh food from the last shopping trip isn't added to the new one if it can't still be there; the diet someone at home already set isn't overwritten by whoever answers later; what the AI does doesn't overwrite what someone changed in the meantime and, if the connection drops, it's neither given up for lost nor done twice |
| `check:menu` | What the AI knows before planning, why dishes with something the home avoids are swapped, and the rules that rewrite the week |
| `check:evita` | What isn't eaten at home: what each food is from its name, how “ingredients to avoid” is read, which dishes contain it and which allergens each one has |
| `check:aguanta` | How long it says undated fresh food keeps, and that it never calls it expired |
| `check:platos` | Which dishes you can make from the pantry, not counting what may be gone, which product can stand in for another, that the button promises what the screen then shows, and that the built-in recipes say how to make them |
| `check:hoy` | What the first screen suggests: what to use up and in which order, when to ask what you're eating, that it agrees with the list, and which week to plan depending on the day |
| `check:cocinado` | How much comes out of the pantry when you cook and how much goes in when you shop, in which unit, and what each thing usually weighs or holds |
| `check:cocina` | Cooking mode: where it picks up, what it offers at the end and which times it detects |
| `check:repaso` | Which products the weekly pantry review asks about, what may be gone, when the whole pantry has gone quiet, and how long a half-finished review lasts |
| `check:motivos` | What the list counts as being at home, the text that explains why something is suggested, and how much it suggests adding |
| `check:rotulos` | The key that identifies receipt names |
| `check:ticket` | Reviewing a receipt: what gets recognized when it's read, that a new product isn't a decision, which lookalikes it asks about, and that what's read is what goes in |
| `check:receta-ia` | That the AI fills in quantities without renaming the ingredients |
| `check:receta-pegada` | How a recipe copied from a site or a message is read, and which field each part goes to |
| `check:receta-enlace` | Pasting a recipe link: which addresses the server is allowed to visit, which lines of the page are the recipe, and how the form ends up |
| `check:alexa` | The state of a conversation with Alexa |
| `check:acciones` | That a `"use server"` module only exports actions |
| `check:fallos` | What gets logged when something fails: that it carries nobody's data, that a logging outage doesn't break anything, and when an alert is sent |
| `check:copias` | The database backups: that only whoever has the key can open them, that half a backup never passes for a good one, and the SQL that restores it |
| `check:nivel` | How high the liquid goes in each product and which drawing each name gets |
| `check:adivina` | The icon for each product, with real names |
| `check:iconos` | That the drawings the app uses come from the originals |

</details>

`check:bundle` compares the JavaScript shared by every route, and each layout's, against
a budget, and `check:legal` stops the legal texts from being deployed without the owner's
details.

Before any `git push` that Claude Code makes, a hook runs the production build with those
checks and blocks the push if it fails, because `main` deploys straight to production.

Outside the app, two scheduled jobs in a private repository make an encrypted copy of the
database every night and send an email when something fails
([how they work and how to recover something](docs/copias-y-avisos.md), in Spanish).

## Structure

```
src/app/                  Routes (App Router); (app)/ is the signed-in part
src/features/<feature>/   components/, actions.ts, queries.ts and schemas.ts
src/components/           Shared UI; ui/ holds the shadcn components
src/lib/                  Supabase clients, AI, dates, usage tracking…
supabase/migrations/      Schema, RLS policies and functions
scripts/                  The check:* scripts and utilities
docs/                     Alexa skill, backups and alerts, specs and finished plans
```

## Running it locally

The repo is public to be shown, but you can run it. You need Node 24 and free accounts
on Supabase, Clerk and [Google AI Studio](https://aistudio.google.com/apikey).

```bash
npm ci
cp .env.example .env.local        # every variable is explained there, in Spanish
npx supabase login
npx supabase link --project-ref <your-project>
npx supabase db push --remote     # applies the migrations
npm run dev
```

Clerk connects to Supabase as a third-party auth provider
([Supabase's guide](https://supabase.com/docs/guides/auth/third-party/clerk)).
Notifications and Alexa are optional: without their variables they stay off. The skill
has its own guide in [docs/alexa](docs/alexa/README.md), in Spanish.

## Documentation

[AGENTS.md](AGENTS.md) is the technical documentation: conventions, the design system's
rules and what each check watches. It's also what Claude Code reads before touching
anything. The plans already carried out are kept in `docs/historico/`, as a record of how
each thing was decided. All of it is in Spanish.

## License

The repository is public so it can be read, but it has no license for use: all rights
reserved ([LICENSE](LICENSE)). You may clone it and run it on your own machine to evaluate
it or propose changes, without deploying it for others or redistributing it.

The product drawings were made for the app and live in `assets/nivel/`. The ones from the
previous look, which can be turned back on in the settings, are
[Fluent Emoji](https://github.com/microsoft/fluentui-emoji), by Microsoft, under the MIT
license, except for 55 of our own in `assets/product-icons/`. Their license notices, and
those of the shadcn/ui components, are in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
