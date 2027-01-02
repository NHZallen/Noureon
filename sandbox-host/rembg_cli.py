#!/usr/local/bin/python
"""`rembg input output`: removes the background of a picture (the CLI store's rembg tool). The model is in the image; nothing is fetched.

The package's own command line drags in a web interface, so this is the part of it the store needs."""
import argparse
import os
import sys

# Numba (used for the soft edges) compiles on first use and needs somewhere it may write.
os.environ.setdefault('NUMBA_CACHE_DIR', '/tmp/numba')
os.environ.setdefault('U2NET_HOME', '/opt/models')


def main():
    parser = argparse.ArgumentParser(prog='rembg', description='Remove the background of a picture.')
    parser.add_argument('input', help='the picture to read')
    parser.add_argument('output', help='the picture to write (PNG, which keeps the transparency)')
    parser.add_argument('-a', '--alpha-matting', action='store_true', help='softer edges (hair, fur); slower')
    parser.add_argument('-m', '--mask', action='store_true', help='write the mask (white is the subject) instead of the cut-out')
    args = parser.parse_args()
    if not os.path.isfile(args.input):
        parser.error(f'no such file: {args.input}')

    from PIL import Image
    from rembg import new_session, remove

    with Image.open(args.input) as picture:
        result = remove(picture, session=new_session('u2net'), alpha_matting=args.alpha_matting, only_mask=args.mask)
    if not args.output.lower().endswith(('.png', '.webp')) and result.mode == 'RGBA':
        parser.error('write a .png or .webp file: other formats cannot keep the transparency')
    result.save(args.output)
    print(args.output)
    return 0


if __name__ == '__main__':
    sys.exit(main())
