# Homepage editorial media

Created 2026-12-05 using the built-in image_gen tool. Files ending in `-editorial.webp` are fictional AI-generated category illustrations in a photographic style, not records of a named tournament, restaurant, real club, or course. No event, facility, person, restaurant endorsement or partnership is implied. Original PNGs are retained in the generation workspace; WebP files are 960px wide, quality 82. The actual YouTube preview still comes from the existing public video API. No changes to course verification or event data.

Shared prompt: photorealistic-natural; premium Korean park-golf homepage category thumbnail; landscape 1536x1024, subjects safe for 16:9 crop; natural skin/materials, warm daylight, restrained forest green, ivory and muted tan, no text/logos/watermark/collage/CGI; generic fictional setting.

- `tournaments-editorial.webp`: older Korean woman using a short wooden-headed park-golf club and bright ball on a green, several players observing, candid concentration, no regulation golf irons or carts.
- `food-editorial.webp`: Korean lunch for two on oak table by a bright window, stone-pot rice, soybean stew, grilled fish and vegetable side dishes, realistic ceramics, no people or restaurant branding.
- `club-pro-editorial.webp`: three older Korean club members reviewing a paper scorecard and tablet on a sunny clubhouse terrace, warm teamwork, unreadable tablet screen, no invented UI.
- `clubs-editorial.webp`: four older Korean friends with short park-golf clubs walking and chatting beside a riverside fairway, candid three-quarter rear shot, warm sidelight, no stadium or advertising.

Video fallback: reuse the previously generated photographic media image at assets/dafun/generated/media.webp. A verified YouTube thumbnail replaces it when available. The old SVG files remain unused for rollback.


## Cinematic hero
- File: hero-aerial-editorial.webp. Built-in image_gen, 2026-12-05. Fictional generic riverside park-golf landscape, no named real course.
- Prompt: premium photorealistic aerial editorial landscape, 16:9; compact Korean riverside park-golf fairways, modest paths and small flags, distant low mountains, late-afternoon light; forest green, muted sage, ivory, warm gold; dark forested negative space on left for white title, river and fairway on right; no text/logos/carts/large bunkers/CGI.
- Actual drone video is separately sourced at runtime from the existing YouTube search API, identified and attributed in the user-initiated player. It is not claimed to be PARKDA-produced footage. Closing the player removes the iframe and stops playback.
