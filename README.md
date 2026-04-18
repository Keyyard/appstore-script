# Appstore Submission Localization Helper

A Chrome extension that copies App Store submission fields from your primary language to all other localized languages in one click.

## What It Does

When preparing an App Store submission, you often write metadata in your primary language and then need to duplicate it across every other localized language before translating. This extension automates that tedious step.

**Fields copied:**
- Promotional Text
- Description
- Keywords
- Support URL
- Marketing URL
- What's New *(update submissions only)*

## Installation

1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer mode** (toggle in the top-right corner)
3. Click **Load unpacked**
4. Select this folder

## Usage

1. Go to [App Store Connect](https://appstoreconnect.apple.com) and open your app
2. Navigate to **Distribution → [version] Prepare for Submission**
3. Click the blue globe button **⊕** in the bottom-right corner of the page
4. The panel scans the page and shows:
   - Your **primary language** (source)
   - All other **localized languages** (targets)
   - Which fields were detected
5. Uncheck any fields you don't want to copy
6. Click **Copy Primary → All Languages**
7. Watch the progress bar — the extension switches languages automatically
8. Click **Save** in App Store Connect when done

> The extension only copies to languages already added in the "Localized" section.  
> Languages in "Not Localized" are ignored — add them first in App Store Connect if needed.

## Notes

- **What's New** only appears for update versions (v1.1+), not for the initial submission
- After copying, the fields contain your primary language text — translate each language separately afterward
- The extension does not auto-save; you must click the Save button yourself
- Works across SPA navigation — no page refresh needed when moving between sections

## Files

```
├── manifest.json   Chrome extension manifest (MV3)
├── content.js      Main logic injected into App Store Connect
├── README.md       This file
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```
