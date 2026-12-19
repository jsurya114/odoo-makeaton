# J-061: The operator's job screen only uploads photos

## What changed

After a job is finished, the operator's phone shows the finished-work photos and the "Add another photo" button. As soon as there is one photo, a **Save** button appears under it; it shows a "Photos saved" message and goes back to the day. Photos are still sent the moment they are taken, so Save only closes the job screen. The "Farmer confirms" and "Farmer disagrees" buttons are gone from that screen.

The farmer's answer is taken by the office on the "Finished jobs" review screen (`/review`), which keeps the same Confirm and Dispute buttons (`ConfirmPanel`). No API or database change.

## Why

The operator's job is to take and upload the photos. Asking the farmer to press buttons on the operator's phone was confusing and let the operator answer for them.

## Checked

`npm run check` (no screen test needed: the page only drops a component).
