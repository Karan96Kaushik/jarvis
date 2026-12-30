# Privacy notice

> **Draft, 30 December 2026. Not ready to publish.** Fill in everything in [square brackets], then have it checked by whoever handles
> privacy for you. Delete this box and the notes at the end before publishing.

Last updated: [date]

**In short:** your camera picture stays on your device. We count visits with Google Analytics only if you say yes. Everything works the
same if you say no.

## Who we are

This site is run by [name of the person or company responsible], [postal address]. For anything about privacy, write to
[privacy contact email].

## Your camera

You can play without a camera. If you choose to play with one, your browser asks for permission first.

- The picture is used to follow your hands. In JARVIS it also follows your face and eyes, and in Heavyhand it finds the outline of
  people, so that giants can pass behind them.
- All of this happens in your browser, on your device. We never receive the picture, or the hand, face and eye positions worked out
  from it. Nothing is recorded, and the microphone is not used.
- It is not used to work out who you are.
- The camera stops when you go back to the menu or close the page. You can also withdraw permission in your browser's settings.

Other people may be in view of your camera. Please let them know.

## What is kept on your device

The games save a few things in your browser so they are there next time: scores and levels won, elements you have found, the city you
have built, your sound and picture settings, and your answer about analytics. If you calibrate eye tracking in JARVIS, the numbers that
match your eye movements to your screen are saved too, but no picture is.

We cannot see any of this. It stays until you clear this site's data in your browser.

## Analytics, only if you accept

If you press **Accept**, we load Google Tag Manager and Google Analytics to learn how many people visit and what they use. If you press
**Decline**, or do not answer, neither is loaded.

**What Google Analytics collects:** pages viewed, scrolling, clicks on links to other sites, downloads, and use of forms, searches and
videos where a page has them; your type of device, browser and screen, your language, and the page that sent you here; your rough
location, worked out from your internet address; and a random number, kept in a cookie, that tells one browser from another.

It does not receive your camera picture, or anything worked out from it.

| Cookie | What it is for | How long it lasts |
| --- | --- | --- |
| `_ga` | Tells one browser from another | Up to 2 years |
| `_ga_3PLBNYL8DV` | Keeps track of a visit | Up to 2 years |

**Our legal reason** for this is your consent. You can change your mind at any time with **Cookie choices**, at the foot of the menu.
Declining deletes these cookies and stops any more being collected. It does not undo what was collected while you had accepted.

**How long it is kept:** [2 or 14] months in Google Analytics. Totals that do not single anyone out may be kept for longer.

## Who else is involved

- **Google** provides Analytics and Tag Manager, and handles that information for us. It may do so outside the UK, including in the
  United States. [Safeguard relied on for these transfers.] See [Google's privacy policy](https://policies.google.com/privacy).
- **Google's file servers** supply the tracking models when you start the camera, whatever you chose about analytics. As with any
  download, Google sees your internet address and browser type. Your picture is not sent. [Legal reason, such as legitimate interests:
  the camera controls cannot work without these files.]
- **[Hosting company]** serves this site, and may keep short-term logs that include internet addresses. [How long, and legal reason.]

We do not sell your information or use it for advertising.

## Your rights

Under UK data protection law you can ask us for a copy of the information we hold about you, and ask us to correct it, delete it, limit
how we use it or pass it on. You can object to uses based on legitimate interests, and withdraw your consent at any time.

We do not know your name, so we may need the number in your `_ga` cookie to find anything about you.

To use these rights, or to complain, write to [privacy contact email]. You can also complain to the Information Commissioner's Office
at [ico.org.uk/make-a-complaint](https://ico.org.uk/make-a-complaint/).

## Children

[Say who the site is meant for, and what you do differently if children are likely to use it.]

## Changes

If we change how we use your information, we will update this page and its date. If we want to use analytics for something new, we will
ask you again first.

---

## Notes for the owner (delete before publishing)

1. **Who is responsible:** name the person or company that runs the site.
2. **Retention:** look in Google Analytics under Admin, Data retention. The choice for a standard property is 2 or 14 months.
3. **Google settings:** check that Google signals, ads personalisation and data sharing are off. If any is on, "or use it for advertising"
   may be untrue. Also check that you have accepted Google's data processing terms.
4. **Transfers:** ask your privacy lead which safeguard applies to information sent to the United States.
5. **Hosting:** the site is not hosted yet. Add the company and its log settings once it is.
6. **Children:** these are games, so children may well use them. If so, the ICO's Children's Code is likely to apply.
7. **"We will ask you again":** the banner does not do this by itself. Change `KEY` in `src/consent.ts` to ask everyone again.
8. **Scope:** this covers the `jarvis` app only. Air Guitar is a separate page that loads its tracking library from jsDelivr.
9. **Linking:** once approved, link it from the banner and the foot of the menu.
