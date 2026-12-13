Tutorial videos
===============

Put tutorial video files here. They are served at /tutorials/media/<file>.

  tutor.mp4  ->  /tutorials/build-a-website-with-ai/

Limits & tips
- Cloudflare Pages accepts files up to 25 MiB each. Export at 1080p or 720p, H.264 (MP4),
  and compress if needed (HandBrake preset "Fast 1080p30" or "Fast 720p30" is usually enough).
- If you replace a video with a new one, give it a new file name (e.g. tutor-v2.mp4) and update
  the <source src="..."> in the tutorial page, so visitors don't get the old cached copy.
- Until the file exists the page shows "Video coming soon" and the written steps still work.
