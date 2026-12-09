# Flow Admin

The admin page for Flow (the staff app at https://wfc-systems.github.io/wfc-claim-builder/).

- make, turn off, remove staff accounts and give them a first password
- look after the company Claude connection (key and daily limit)
- change the admin code

It is three static files (`index.html`, `admin.css`, `admin.js`) and talks only to the company inbox (a Google Apps Script).
The inbox checks the admin code on every call, so this page is not a lock by itself: a wrong code gets "no" from the inbox.
Open https://wfc-systems.github.io/wfc-flow-admin/ and enter the admin code.
