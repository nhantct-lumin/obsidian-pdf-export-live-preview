# Troubleshooting

Find what you see, then try the fix. If none helps, [report a bug](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/issues/new/choose) with the plugin's version (Settings → Community plugins), your Obsidian version and operating system, and the exact message. Leave out API keys, email addresses and private notes.

## Exporting

**"Export to PDF needs the Obsidian desktop app."**
Exporting uses the desktop app's print engine. On a phone or tablet, export on a computer; the panel and uploads still work on mobile.

**An image shows as "[Image not included: …]".**
- Images from the web are left out unless you turn on **Images from the web** in settings: by default exporting never uses the network. Or save the image into the vault and embed it with `![[image.png]]`.
- An image over 50 MB, or images past 250 MB in one export, are left out too, and the export window says how many. Make the image smaller (a JPEG of a few MB prints just as well), or split the export.

**"Web content not included" or "Embedded note not included…".**
An embedded web page, video, or a note that loads something from the web can't be printed without the network. Paste the content into the note, or take a screenshot into the vault.

**The status line says "Some content was still loading when the pages were made".**
A diagram, math or another plugin's block hadn't finished drawing. Wait a moment and change any option to make the preview again, or export again. If one plugin's blocks never print, report it with the plugin's name.

**A block from another plugin prints empty.**
Keep Obsidian's window visible while the PDF is made: some plugins, such as Tasks and Charts, only draw while it is. Then check the note in reading view. If the block is empty there too, the cause is the other plugin.

**A table made with Table Extended prints as text.**
Tables marked with `-tx-` only work in Obsidian's own reading view. Put the table in a `tx` code block instead.

**An SQLSeal table says "Shows 20 of 60 rows".**
The plugin shows long results in pages, and only the first page is there to print. Add a line with `HTML` before `SELECT` to get a plain table with every row.

**"Turn on the Bases core plugin…" when exporting a base.**
Bases is a core plugin. Turn it on under **Settings → Core plugins**, then export again. While it is off, bases embedded in notes print as Obsidian shows them, without their rows.

**A base prints without results, or a canvas prints a card as plain text.**
A base whose filters or formulas have a mistake prints Obsidian's error message: open the base and fix it there. A canvas card whose file was moved or deleted prints as its name only.

**A web image prints as a broken image.**
With **Images from the web** on, the image is downloaded when the PDF is made. The site may be down, need a sign-in, or block downloads. Save the image into the vault instead.

**"The appendix … in pdf_appendix was not found" or "…is not a PDF".**
Check the link in the note's `pdf_appendix` property: it must point to a PDF in the vault, such as `[[Terms.pdf]]`. Only PDF files can be appended.

**"The appendix … is protected with a password".**
Its pages can't be copied. Open the PDF in a viewer that can remove the password, save a copy without it, and append that.

**The PDF is too large to send.**
Set **Images** on the **Document** tab to **Small, for reading on screen**. Most of a PDF's size is usually its images.

**Links or bookmarks don't work in a two-pages-per-sheet PDF or a booklet.**
The pages are drawn onto new sheets, and links, bookmarks and fillable fields don't carry over. Export with one page per sheet for a PDF to read on screen, and use the other layouts for printing.

**Math or a diagram looks different from the editor.**
Math is printed with MathJax's own fonts. Diagrams print as Obsidian draws them in reading view. Open the note in reading view: if it looks wrong there too, the cause is the note or the other plugin.

**The fonts look wrong, or some characters are boxes.**
The PDF uses your system's fonts. For Chinese, Japanese, Korean or other scripts, install a font for that script. On Windows, flag emoji show as two letters ("VN"), because Windows has no flag emoji.

**Right-to-left text is on the wrong side.**
The direction of each paragraph comes from its first letter. A paragraph that starts with a Latin word is laid out left to right; start it with a right-to-left word.

**The watermark image isn't found, or is refused.**
Type its path from the vault root (`Assets/logo.png`) or its file name. It must be PNG, JPEG, GIF, WebP or SVG, and no larger than 1 MB.

**A note's options don't apply.**
Check the property names and values against the list in the README ("Options in a note's properties"). A value that isn't valid is ignored. `pdf_preset` must match a preset's name exactly.

**"This plugin has no record of how this PDF was made…" on Export again.**
**Export again** works for PDFs the plugin exported on this device since 0.7.0, and not for PDFs made from a selection. Export the note instead.

**The export takes long or Obsidian slows down.**
Large images take the memory. Use smaller images, or export fewer notes at once (up to 200 per export). Page numbers in the contents print the PDF twice; turn them off for a faster export.

## Printing

**"Print failed: No printer is set up on this computer."**
Add a printer in your system's settings, or a "Save as PDF" printer. Or select **Export** and print the PDF from any PDF viewer.

**Print doesn't print the booklet or the appended PDFs.**
Print sends the note's own pages, laid out by the printer. Save the PDF and print it from a PDF viewer to get the booklet order and the appendices. For a booklet, print on both sides and flip on the short edge.

**The print window doesn't appear.**
It opens over the window that shows the pages. Look behind Obsidian, or close the page window to cancel and select **Print** again. If it still doesn't open, export the PDF and print it from a PDF viewer.

## Uploading

**"Connect your Lumin account first…"**
Run **Connect account** and paste an API key. In Lumin: **Settings → Developer settings → API keys**. Only workspace owners can create keys.

**"Lumin rejected your API key…"**
The key was revoked or has expired. Make a new key in Lumin and run **Connect account** again.

**"Could not reach Lumin…"**
Check the internet connection, a VPN or a firewall, then try again. Nothing was uploaded.

**"This file is … MB, over the 200 MB upload limit" or "Lumin says the file is too large for your plan".**
Free Lumin plans take PDFs up to 20 MB and paid plans up to 200 MB. Export again with smaller images, or check your plan in Lumin.

**"This file is … MB, over the 50 MB upload limit on phones and tablets."**
An upload holds the whole file in memory, about twice over, which a phone may not have to spare. Upload the file from Obsidian on a computer, where the limit is 200 MB.

**"Lumin is limiting requests right now…"**
Wait for the time the message gives, then try again.

**"Workspace unknown…"**
Open the plugin settings and select **Test connection**.

**I edited a PDF after uploading it, and Lumin still has the old one.**
The copy in Lumin is separate; nothing syncs. Use **Upload new version** in the panel. Lumin can't replace a document, so the earlier one stays in Lumin; delete it there if you no longer need it.

**A PDF shows as Local although I uploaded it.**
The panel knows about uploads made through this plugin, from their tracking notes. If the tracking note was deleted or moved out of the tracking folder, the PDF shows as Local again. Lumin doesn't let plugins list the documents in a workspace.

## Settings and data

**Where is my data?**
Settings are in `.obsidian/plugins/pdf-export-live-preview/data.json`. The API key isn't: it is in Obsidian's secret storage on this device. Tracking notes are in the tracking folder (default `Lumin/Tracking`).

**I went back to an older version of the plugin.**
Your settings are kept. From 1.0.0 on, a version also keeps the settings it doesn't know, so going back and forward again loses nothing.

**I want to remove everything.**
Run **Disconnect account** to remove the API key, then uninstall the plugin. Delete the tracking folder if you no longer need the tracking notes. Documents you uploaded stay in Lumin; delete them there.
