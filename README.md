# TikSave

Download images from TikTok slideshow posts — no watermarks, no fuss.

Paste a TikTok photo/slideshow URL, preview all the images, and download them individually or as a zip. Works great on mobile.

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.x-000000?logo=express&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)

---

## Screenshots

<table>
  <tr>
    <td align="center"><strong>Dark mode — landing</strong><br><img src="screenshots/dark-desktop.PNG" width="400" alt="Dark mode landing"></td>
    <td align="center"><strong>Dark mode — image grid</strong><br><img src="screenshots/dark-desktop-fetched.PNG" width="400" alt="Dark mode with images loaded"></td>
  </tr>
  <tr>
    <td align="center"><strong>Light mode — multi-select</strong><br><img src="screenshots/light-desktop-multiselect.PNG" width="400" alt="Light mode with multi-select"></td>
    <td align="center"><strong>Lightbox preview</strong><br><img src="screenshots/lightbox.PNG" width="400" alt="Lightbox fullscreen view"></td>
  </tr>
</table>

---

## Features

**Downloading**
- Save images with no watermark (extracts raw CDN URLs from TikTok's page data)
- Per-image **Save** button — tap once to download a single slide
- **Bulk zip download** — select multiple images and get them all in one `.zip`
- **Copy to clipboard** — copies the selected image as a PNG

**Viewing**
- Lightbox with full-screen preview
- Keyboard navigation (← → arrows, Esc to close)
- Touch swipe for left/right navigation on mobile
- Quality selector — choose between Best / Medium / Compressed / Low quality variants

**Selection**
- Individual checkboxes per image (desktop/tablet)
- Select All / Select None controls
- Selection counter in the sticky download bar

**UI / UX**
- Dark mode by default, light mode toggle (persisted in localStorage)
- Mobile-first layout — 2-column grid on phones, 3+ columns on desktop
- Per-card Save button on touch devices (no multi-select needed)
- iOS safe area / notch support
- Download progress bar and toast notifications
- Loading skeleton with shimmer animation

---

## Usage

1. Find a TikTok **photo/slideshow** post (not a video).
2. Copy the post URL (e.g. `https://www.tiktok.com/@username/photo/1234567890123456789`).
3. Paste it into TikSave and press **Fetch**.
4. Browse the images. Tap/click any image to open the lightbox.
5. **Mobile:** tap the **Save** button on any card to download it.
   **Desktop:** check images you want → choose a quality → click **Download as Zip** or **Copy Image**.

> **Note:** TikSave only works with image/slideshow posts. Video-only posts are not supported.

---

## Known Limitations

- **Image posts only** — video posts are not supported
- **Clipboard API requires HTTPS** in production (works fine on localhost)
- **TikTok may change their page structure** at any time, which could break scraping
- Rate limiting or bot detection by TikTok may occasionally cause fetch failures

---

## License

MIT — see [LICENSE](LICENSE) for details.
