---
title: What Is a LUT, and Why True Color Does the Math
description: How LUTs work, what 17, 33 and 65 point tables lose, and why True Color, a photo editor for iPhone, calculates your edits instead.
date: 2027-01-01
image: /posts/img/lut-cube.webp
alt: A cube of colors that begins as loose points at the left and grows together into solid color at the right
label: Color
---
Plenty of photo filters are LUTs: small files with the answers already inside. It’s a clever trick, and we use it too. But when you move a slider in True Color, the app works the color out again, from your photo and your settings. Here’s why we took the longer road.

## What is a LUT?

LUT stands for lookup table. Think of a phrase book for color: this blue becomes that teal, this gray becomes a warmer gray. Someone makes an edit once and writes the translations down, and after that an app only has to look them up.

### 1D or 3D

A 1D LUT is three separate lists, one each for red, green and blue. It works like curves: it can change brightness, contrast and the balance between the channels. But the new red depends only on the old red. So a 1D LUT can’t touch saturation, and it can’t recolor a blue sky without shifting the grays too.

A 3D LUT looks at all three channels at once. Its table is a cube: red runs along one side, green along another and blue along the third, and every point inside holds a finished color. That’s how it can turn blues teal and leave grays gray.

### What’s inside a .cube file

Plain text. You can open one in any text editor. This is the start of the table from the demo further down:

```
LUT_3D_SIZE 33
0.0140 0.0140 0.0140
0.0286 0.0140 0.0140
0.0483 0.0140 0.0140
0.0729 0.0140 0.0140
```

Each line is one point, and the three numbers are the red, green and blue that come out, from 0 to 1. The file never says which color went in, because the order is fixed: red changes fastest, then green, then blue.

### Between the points

A photo can hold more than 16 million colors, and nobody writes down all of them. A grid usually has 17, 33 or 65 points along each side, so most colors fall between them and the app blends the neighbors. Trilinear interpolation takes the eight corners of the small cube around a color and averages them by distance. Tetrahedral interpolation uses only four of them, and tends to keep grays cleaner.

Either way it’s a handful of reads for each pixel, however complicated the edit was. That’s why LUTs are easy to share and always fast.

## 17 vs 33 vs 65 points: size and precision

LUTs come in different resolutions. More points mean a closer match and a heavier file. We took one strong edit, with steep contrast and much deeper blues, and ran 60,000 random colors through it twice: calculated, then looked up in a table.

| LUT points | Colors stored | .cube file | Colors off | Worst miss |
| 17 | 4,913 | 0.1 MB | 9% | 44 |
| 33 | 35,937 | 1 MB | 3% | 19 |
| 65 | 274,625 | 7.4 MB | 0.4% | 10 |
| **Math** | **0** | **0 MB** | **0%** | **0** |

Misses are in levels, out of the 255 a channel has, and “colors off” counts those that missed by more than two. The calculated edit is what we measure against, so its own row is all zeros.

A gentle look had no such trouble: with 33 points its worst miss was about one level. The losses gather where an edit turns sharply.

The reason is in the gaps. In a 17 point table the neighbors stand 16 levels apart, in a 33 point one 8, and in a 65 point one 4. Whatever the edit does inside a gap, the table replaces with a straight line. So a smooth sky can pick up a fold that was never in the photo.

![One sweep of blues after the same edit: calculated, from a 33 point table and from a 17 point table](/posts/img/lut-strips.webp "One edit over a sweep of blues. The bottom strip has folds the top one doesn’t.")

A calculation has no such trade to make. It’s exact at any setting and weighs next to nothing, because all a layer has to keep is where you left its sliders.

## What a LUT can’t know

Precision is the smaller problem. The bigger one is that a table sees a color and nothing else about the picture.

- **Where it is.** A blue sky and a shirt of the same blue get the same answer.
- **What’s around it.** Film grain, glow, halation, sharpening and a vignette all depend on a pixel’s place or its neighbors. A table can’t hold them.
- **What the numbers mean.** A LUT made for flat log video expects flat log video. Put it on an ordinary photo and the contrast goes through the roof, and the table can’t tell.
- **What you meant.** The steps behind the look are gone. You can turn the whole thing down, but you can’t ask for the same look with softer shadows.

## LUT vs math: try both

Here is one edit in both forms, side by side. To begin with, you can’t tell them apart. The LUT on the left has a single control, Intensity: more of the look, or less. On the right the same edit is calculated, so every part of it moves. It can also do two things a table has no room for: darken only the corners, and keep off the boat.

::embed lut-vs-math "Drag the sliders and see which photo follows. Bake LUT writes your colors into a new 33 point table, and the vignette and the mask stay behind. It’s a small demo made for this page. The app goes much further."

## Why we do the math

An adjustment layer in True Color is a calculation, and it stays one. Set the contrast today, come back next week and change only the contrast. Your color, your masks and the original photo are all where you left them.

It also means layers can work together. Each one takes the result of the layer below it, with its own opacity and its own mask, so you can warm the light on a face and leave the window behind it cold.

A LUT does win on speed, and we measured by how much. In our test on an iPhone Air, 12 calculated layers of curves and color took about 4 milliseconds a frame. One table standing in for all 12 took about half a millisecond. But at 60 frames a second there are 16 milliseconds for each frame, so we’re glad to spend four of them and keep all 12 layers yours to change.

## So, are LUTs bad?

Not at all. Many of our built-in filters are LUTs, and with Pro you can import your own .cube and .3dl files, up to 65 points a side. What matters is what you can do next. In True Color a filter is a layer: turn its Intensity down, keep it off part of the photo with a mask, or put Curves on top of it.

Use a LUT for the starting point, and the math for everything you want a say in. To see the difference, add a filter to one of your photos in [True Color](/), put Curves above it, and then switch the filter off. Your curve is still there.
