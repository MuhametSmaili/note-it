![LOGO](./src/styles/images/noteIt_cover.png "Logo")

# Note It

**NoteIt is a feature-packed, note-taking extension with OCR support for chrome.  
You can take notes, convert images to text, download notes to pdf, and more.**

[![](https://img.shields.io/chrome-web-store/v/gkfjolpbhbinhoaehiejoglclongclld?color=%23023047&style=for-the-badge)](https://chrome.google.com/webstore/detail/noteit/gkfjolpbhbinhoaehiejoglclongclld) ![GitHub](https://img.shields.io/github/license/MuhametSmaili/note-it?color=%23023047&style=for-the-badge) ![GitHub last commit](https://img.shields.io/github/last-commit/MuhametSmaili/note-it?color=%23023047&style=for-the-badge) ![GitHub release (latest by date)](https://img.shields.io/github/v/release/MuhametSmaili/note-it?color=%23023047&style=for-the-badge)

---

## Features

- ✍ Take notes in rich formatting.

  - ✅ Markdown support

- 👀 Open the extension as a pop-up or re-sizable window.
- 🎨 Three different themes: Light, dark & dim.
- 📸 Take a screenshot of the active tab and:

  - ✂️ Copy the cropped image
  - 📜 Convert to text (OCR support)
  - ✔ Download the cropped image

- 💾 Save notes on your local machine

  - 🗃 Notes folder
  - ⭐ Make notes as favorite

- 📁 Download note in PDF or Markdown format
- 🗄 Convert your images to text (this feature works only when the extension is in window mode)

### [Check video](https://www.youtube.com/watch?v=jxBAMwxbk78 "https://www.youtube.com/watch?v=jxBAMwxbk78")

## Contributors

[![](https://github.com/MuhametSmaili.png?size=100&fit=cover&mask=circle)](https://github.com/MuhametSmaili) [![](https://github.com/bkrmadtya.png?size=100&fit=cover&mask=circle)](https://github.com/bkrmadtya) [![](https://github.com/altinsmaili.png?size=100&fit=cover&mask=circle)](https://github.com/altinsmaili)

🎨 Designed by : [Altin Smaili](https://www.figma.com/file/h66qGHcw4DzCZMotoqioTV/Note-It?node-id=2%3A121)

## Main libraries used

- [React](https://reactjs.org/)
- [Tiptap](https://tiptap.dev/)
- [tesseract.js](https://tesseract.projectnaptha.com/)
- [pdfmake](https://pdfmake.org/#/)
- [html-to-pdfmake](https://github.com/Aymkdn/html-to-pdfmake)

## CI and releases

Pull requests targeting `main` and pushes to `main` run CI tests and a production build using Node.js 26.

To prepare a release, run **Chrome extension release** manually from `main` with the proposed `vX.Y.Z` tag. This checks the Store version and builds the Chrome ZIP for review.

To release, publish a stable GitHub Release for that tag on `main`. Actions tests the tagged commit and attaches the ZIP and checksum. After it verifies the attachment, it submits the same ZIP to the Chrome Web Store for review. An approved update stays staged until you publish it in the Store dashboard.

If Chrome submission fails after the ZIP was attached, run **Chrome extension release** manually from `main` with the same tag and **Submit the ZIP already attached to a published GitHub Release for staged review** selected. This verifies the checksum and uses the existing ZIP.
