AI Helper character avatars (dashboard > Help > AI Helper)
==========================================================

Replace these placeholder images with your own pictures. Keep the SAME file names:

  kodi.png    Kodi   - Code Buddy
  r4335.png   R4335  - Senior JavaScript Software Engineer
  reza.png    Reza   - Deploy Doctor
  seri.png    Seri   - Design & Copy

Tips
- Square image, at least 256x256 (512x512 is best). PNG format.
- Keep each file small (under ~150 KB) so the page loads fast.
- The face/subject should be in the centre: the avatar is cropped into a round blob shape.

IMPORTANT after replacing an image
/assets/* is cached by browsers for 1 year. Open functions/_aihelper.js and bump
AVATAR_VERSION (e.g. '1' -> '2'), otherwise users keep seeing the old picture.

If an image is missing or fails to load, the dashboard shows the coloured initial instead.
