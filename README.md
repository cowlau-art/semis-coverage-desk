# Semis coverage desk

Eight AI chip makers, each with a thesis and the facts that would break it, weighed against graded evidence.
![The front page of the desk](docs/screenshot.png)


I hold strong views about AI chips. The danger with a strong view is that every headline starts to look like support for it. So I write down what would prove me wrong first, and let the desk keep score.

**[Open it](https://jameskaholau.com/projects/semis-coverage-desk/live/)** · [How and why I built it](https://jameskaholau.com/projects/semis-coverage-desk/)

It follows my own copy, which is researched every weekday morning and three afternoons a week. `tools/publish.py` makes this one from it, leaving my private notes out.

## What it does

- **Kill lines.** Each company has a list of facts that would break its thesis, marked clear, watch, near, hit or not yet tested.
- **Graded evidence.** Every item is hard data, a company statement, a forecast, sell-side or press. A forecast, a rating change or a press report can't move a kill line to near or hit by itself.
- **Calls against evidence.** Four standing calls, each with a bar showing what supports it and what argues against it.
- **A claims ledger.** What management promised on the record, scored kept, mixed or missed.
- **A call of the day.** A yes-or-no question on a dated number. Your picks stay in your browser.

## Run it

```
python3 -m http.server
```

Then open http://localhost:8000. There is nothing to install.

## What's here

| Path | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | The page. It draws everything from `state.json` |
| `state.json` | The data: companies, kill lines, evidence with sources, calls, calendar and claims |
| `tools/validate.py` | Refuses a data file with a missing source, a bad grade, a wrong date order or text that runs too long |
| `docs/run-manual.md` | The rules the scheduled AI runs follow, including what they may never change |

To cover other companies, edit `state.json` and the `NAMES` list in the validator, then run `python3 tools/validate.py state.json`.

## Limits

An AI does the research, and a person owns the theses, the kill lines and the calls. Prices and news come from public web pages, linked beside each item, and can be wrong. Not investment advice.

MIT license, for the code. The linked articles belong to their publishers.
