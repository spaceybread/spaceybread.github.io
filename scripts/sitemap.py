#!/usr/bin/env python3
"""Regenerate sitemap.xml from git.

Pages: the CORE list below plus every writing/*.html in git, minus anything
robots.txt disallows. lastmod is the page's last commit date, or today if the
page is staged in the commit being made. Run by .git/hooks/pre-commit.
"""
import datetime
import os
import subprocess

SITE = 'https://logn.space/'
CORE = ['index.html', 'research.html', 'mcidasv.html', 'rayleigh.html',
        'writing/index.html', 'sports/index.html']

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))


def git(*args):
    return subprocess.run(['git', *args], capture_output=True, text=True, check=True).stdout


tracked = set(git('ls-files').split('\n'))
staged = set(git('diff', '--cached', '--name-only').split('\n'))
disallow = [line.split(':', 1)[1].strip().lstrip('/')
            for line in open('robots.txt')
            if line.lower().startswith('disallow:') and line.split(':', 1)[1].strip() not in ('', '/')]

writing = sorted(p for p in tracked if p.startswith('writing/') and p.endswith('.html') and p != 'writing/index.html')
pages = [p for p in CORE + writing
         if p in tracked and not any(p.startswith(d) for d in disallow)]

today = datetime.date.today().isoformat()


def lastmod(p):
    if p in staged:
        return today
    return git('log', '-1', '--format=%ad', '--date=short', '--', p).strip() or today


def url(p):
    return SITE + (p[:-len('index.html')] if p.endswith('index.html') else p)


lines = ['<?xml version="1.0" encoding="UTF-8"?>',
         '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
lines += [f'  <url><loc>{url(p)}</loc><lastmod>{lastmod(p)}</lastmod></url>' for p in pages]
lines += ['</urlset>', '']
out = '\n'.join(lines)

old = open('sitemap.xml').read() if os.path.exists('sitemap.xml') else ''
if out != old:
    open('sitemap.xml', 'w').write(out)
    print('sitemap.xml updated')
