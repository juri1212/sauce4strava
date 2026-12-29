An unofficial fork of [Sauce for Strava™](https://github.com/SauceLLC/sauce4strava) that adds one page: **Activities with Friends**. It counts how many activities of any type you did with each person in a year, and shows which activities they were.

This build isn't made or supported by Sauce, LLC. Please report problems to me, not to them.

## Install (Chrome, Edge, Brave)

1. Download the `sauce-friends` zip below and unzip it into a folder you will keep. The browser loads the extension from there.
2. Open `chrome://extensions` and turn off the original Sauce if you have it. Both change the same Strava pages.
3. Turn on **Developer mode**, click **Load unpacked** and select the unzipped folder (the one containing `manifest.json`).
4. Open Strava, reload the page and choose **Activities with Friends** in Strava's **Training** menu. Counting a year can take a few minutes.

Your settings and synced data from the original Sauce don't carry over.

## Update

There are no automatic updates. Replace the contents of the same folder with the new version, then click the reload button on the extension's card. Don't remove the extension first, as that deletes its data.

## Good to know

- The new page has automated tests against a simulated Strava, so real accounts may turn up surprises.
- Sauce's own supporter features still need a Sauce membership.
