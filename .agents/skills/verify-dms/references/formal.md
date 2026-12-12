# Formal checks

| You changed | Run |
| --- | --- |
| A file a `formal-*` skill's coverage record lists | `node .agents/skills/<formal-skill>/check.mjs` |

The TLA+ checks need Java 21 (temurin). Without it, leave them to CI (`formal`, `formal-generated`) and say so in your reply. The fast-check ones need only Node.
