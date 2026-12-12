# goal dashboards: generative ui review and recommendation

Issue #44. A goal written in plain words becomes a plan and a progress dashboard under its slice. This is the
review asked for before building, and the reasons for what was built.

## what the dashboard has to do

- Be made of a small number of known pieces (a chart of hours against the estimate, a list of steps, a log button,
  a days-left count), bound to data the app already keeps: logged hours (`activities`), project steps, goals and
  their revisions, the calendar.
- Cost almost nothing to make: one goal should not need a large model, and opening the slice should never call one.
- Look like the rest of the app: the theme tokens and accent only (AGENTS.md, color), lowercase copy, no helper text.
- Run offline and on every device, from what rides in the product state.
- Grow: a new kind of widget should be one entry in a catalog, not a new screen.

## options looked at

### 1. vercel ai sdk generative ui (`streamUI`, rsc, tool-call → component)

The model calls tools and the server streams react components back. Strong for chat, but it needs a server
runtime with react server components; this app is a static site and a capacitor shell with no server of its own.
Every render is a model call, which is the opposite of "render deterministically, call the model once". Ruled out.

### 2. thesys c1 (hosted "generative ui api")

The model returns a ui description its own sdk renders. It is a hosted service with its own components and
styling, so the app's tokens and copy rules would be fought rather than kept, and goal text would go to another
company. It also costs per render. Ruled out on privacy (AGENTS.md: personal words go to the bridge or the key only)
and on look.

### 3. a2ui (google's agent-to-ui protocol)

A declarative json format: the agent sends a tree of components from a catalog the client trusts, the client
renders it natively, and data is bound by path. This is the right shape: safe (no code from the model), portable,
catalog-driven. The full protocol (surfaces, streaming updates, data model messages) is much more than one card of
widgets needs, and pulling in its renderer would bring its own components.

### 4. json-render style (json-schema / zod catalog, model fills a spec)

The app defines a catalog of components with a schema for each one's props; the model is shown the catalog and
returns a json spec; the client validates the spec against the catalog and renders it with its own components.
Anything not in the catalog is dropped. This is a2ui's core idea without the transport, and fits in a few hundred
lines with no dependency.

### 5. no model for the layout at all (rules pick the widgets)

For one kind of goal the right widgets can be worked out from the plan: an estimate means the hours chart, steps
mean the step list, a date means days left. This costs nothing and is always right for the common case, but cannot
grow to goals the rules did not foresee.

## recommendation (built)

Option 4 with option 5 as its floor, borrowing a2ui's catalog and binding ideas:

- **catalog** (`catalog.ts`): a fixed list of widget types, each with its settings and the data it binds to
  (`hours` = logged hours against the estimate, `steps`, `days` until the target, `log` = the quick button). The
  catalog is the only thing the renderer knows. Adding a widget is one entry and one case in the renderer.
- **config**: a dashboard is a small json object, `{ v, widgets: [{ type, bind, settings }] }`, a few dozen tokens.
  `parseDashboard` validates it against the catalog: an unknown type, a binding the type does not take, or a
  setting out of range is dropped, never rendered.
- **who writes it**: the plan decides it by rule (`dashboardFor`), which is enough for every goal the interview
  makes today. When a model is asked (`dashboardPrompt`), it is the cheapest one, shown only the catalog's one-line
  descriptions and the goal's title, shape and numbers, never the user's other data, and its answer goes through
  the same validation, with the rule's dashboard used whenever the answer is not valid.
- **cache**: the config is stored on the goal with a key made from what it was built from (`configKey`: title,
  shape, step count). Opening a slice reads the stored config; it is built again only when that key changes, that
  is when the goal itself changes, not when hours are logged or the estimate is raised.
- **render**: `GoalDashboard.tsx` draws each widget with the app's own pieces and tokens. Numbers are worked out in
  code (`goalData.ts`) from the data the bindings name; the model never sees or writes a number on screen.
- **interview**: the one place a model talks to the user. Cheapest model, one short request per turn, up to three
  questions, then a plan of steps with minutes and a proposed shape. With no model the goal is planned by hand on
  the same form.

This keeps the model's job to two small structured answers per goal (the plan and, at most, a layout), keeps every
pixel the app's own, and leaves room to add widgets or let a model choose among more of them later.
