#!/bin/sh
set -eu
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
g++ -ffast-math -O3 -fopenmp -std=c++17 tools/clouds.cpp -o "$work/clouds"
w=${1:-4096}
OMP_NUM_THREADS=3 "$work/clouds" "$w" >"$work/sky.rgb"
ffmpeg -v error -y -f rawvideo -pix_fmt rgb24 -s "${w}x$((w/4))" -i "$work/sky.rgb" -frames:v 1 -compression_level 9 public/scattering.png
