# Roadmap

Roz already covers a private list, repeating dates, and optional sync. The items below are not started.

## Reminders when the app is closed

Notifications fire only while a Roz tab or the installed app is open. A real reminder on a locked phone needs a push server and a subscription. That server would be a new trust boundary, so it stays out until someone chooses to run one. The in-page Notification API path should stay for people who do not want that server.

## A fuller quick-add grammar

The parser covers the English and Roman Urdu phrases in the tests. It does not understand every way to say a date ("har doosre hafte", "agle jumeraat ke baad", ranges, or exceptions such as "every day except Friday"). New phrases should land as table-driven tests before the grammar grows.

## Calendar

A month grid would show the same occurrences `occurrencesBetween` already returns. It should not grow a second date engine.

## Repeat from the day you finished

Some habits should schedule the next day from the completion time ("every 3 days after I did it") instead of from the anchor. That is a different rule kind. The current rules stay anchored so rent still falls on the 1st after a late payment.

## Sharing

There is one list per browser profile. Sync copies the whole document to a file or a private repo. It does not merge field by field, and it does not invite another person. A shared list needs identity and conflict handling that this page does not have.

## Import from other apps

JSON merge exists. A Todoist or Reminders import would be a separate mapper into version 1, with tests, not a second storage format.

## Pages on this repository

GitHub Pages can publish one branch per repository. This branch does not switch that setting. Hosting remains a fork, or `node server/local-server.mjs`.
