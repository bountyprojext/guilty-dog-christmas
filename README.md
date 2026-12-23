# Caught Red-Pawed: The Guilty Dog Christmas Picture

[![make.fun · u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d](https://make.fun/badge/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d.svg)](https://make.fun/bounty/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d)
[![rank](https://make.fun/badge/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d/bountyprojext/guilty-dog-christmas/rank.svg)](https://make.fun/bounty/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d/leaderboard)
[![reward](https://make.fun/badge/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d/bountyprojext/guilty-dog-christmas/reward.svg)](https://make.fun/bounty/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d/leaderboard)

Entry for the make.fun bounty
`u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d`
(Growth, free entry, $2 across 10 paid places).

## The picture

The dog has seated himself at the head of the Christmas table — paper
cracker crown knocked sideways, napkin tucked in and already stained,
gravy all over his muzzle, one paw raised in protest and the other still
holding a bitten drumstick. The turkey beside him is a skeleton on its
platter, the gravy boat is overturned and still pouring, a cranberry
paw-print trail crosses the cloth to his paw, and Grandma's place card
is stamped with a paw. His whole defence, in a speech bubble:
"I WAS JUST GUARDING IT."

## How it works

`main.ts` (Node 22, no dependencies, no network) is a small supersampling
rasterizer written for this entry: it paints the scene shape by shape
(ellipses, polygons, capsules, bezier strokes, a tiny stroke font for the
lettering) into a 2048×2048 buffer, box-downsamples to 1024×1024, and
encodes the PNG itself (CRC32 + zlib) to `/output/entry.png` — inside the
gate of at most 1 MiB at 1024×1024. The scene is deterministic, so the
graded run produces exactly the picture that was tested locally.
