"""Fetch licensed source photographs and create small face-card thumbnails."""
from hashlib import md5
from io import BytesIO
from pathlib import Path
from urllib.parse import quote
import json
import os
import subprocess
from html import escape
from PIL import Image, ImageOps

root = Path(__file__).resolve().parents[1]
public = root / 'public'
directory = public / 'faces'
directory.mkdir(exist_ok=True)

ga = ('Prime Minister’s Office, Government of India', 'GODL India',
      'https://data.gov.in/sites/default/files/Gazette_Notification_OGDL.pdf')
by = 'https://creativecommons.org/licenses/by/3.0/'
sa = 'https://creativecommons.org/licenses/by-sa/4.0/'
sources = {
    'Virat Kohli': ('Virat Kohli portrait.jpg', 'Anand Anil', 'CC BY-SA 4.0', sa),
    'Rohit Sharma': ('Rohit Sharma during the India vs Australia 4th Test match at Narendra Modi Stadium.jpg', *ga),
    'MS Dhoni': ('MS Dhoni 2016.jpg', 'Amardeep Singh', 'CC BY-SA 4.0', sa),
    'Jasprit Bumrah': ('Jasprit Bumrah.jpg', 'CRICKETNEXT', 'CC BY 3.0', by),
    'Mitchell Starc': ('Mitchell Starc 2023.jpg', 'Prime Video AU & NZ', 'CC BY 3.0', by),
    'Rishabh Pant': ('Rishabh Pant.jpg', *ga),
    'Hardik Pandya': ('Hardik Pandya in PMO New Delhi.jpg', *ga),
    'Jos Buttler': ('Jos Buttler in 2023.jpg', 'Number 10', 'Open Government Licence 3.0', 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/'),
    'Shreyas Iyer': ('Shreyas Iyer Captain.jpg', 'The Tigers Squadron', 'CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'),
    'Pat Cummins': ('Pat Cummins fielding Ashes 2021 (cropped).jpg', 'SirWellsy99', 'CC BY-SA 4.0', sa),
    'Kagiso Rabada': ('Rabada.jpg', 'Blue Square Thing', 'CC BY-SA 4.0', sa),
    'Shubman Gill': ('Shubman Gill.jpg', 'CRICKETNEXT', 'CC BY 3.0', by),
    'Ravindra Jadeja': ('Ravindra Jadeja in PMO New Delhi.jpg', *ga),
    'Yuzvendra Chahal': ('Yuzvendra Chahal in PMO New Delhi.jpg', *ga),
}
if __name__ == '__main__':
    credits = {}
    for name, (file, artist, license_name, license_url) in sources.items():
        key = name.lower().replace(' ', '-')
        path = directory / (key + '.webp')
        file = file.replace(' ', '_')
        checksum = md5(file.encode()).hexdigest()
        url = f'https://upload.wikimedia.org/wikipedia/commons/{checksum[0]}/{checksum[:2]}/{quote(file)}'
        if not path.exists():
            try:
                data = subprocess.check_output(['curl.exe' if os.name == 'nt' else 'curl',
                    '-fLsS', '--max-time', '20', '-A', 'AuctionXI/1.0 (licensed game portraits)', url])
                with Image.open(BytesIO(data)) as original:
                    portrait = ImageOps.fit(ImageOps.exif_transpose(original).convert('RGB'), (360, 420), centering=(.5, .25))
                    portrait.save(path, quality=87)
            except Exception as error:
                print(name, error)
                continue
        credits[name] = dict(src='/faces/' + path.name, source='https://commons.wikimedia.org/wiki/File:' + quote(file),
                             artist=artist, license=license_name, licenseUrl=license_url)
    (public / 'portraits.json').write_text(json.dumps(credits, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    rows = ''.join(f'<li><a href="{item["source"]}">{escape(name)}</a> · {escape(item["artist"])} · '
                   f'<a href="{item["licenseUrl"]}">{item["license"]}</a></li>' for name, item in credits.items())
    (public / 'credits.html').write_text('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
        '<title>AUCTION XI · Photograph credits</title><style>body{background:#070b14;color:#f4f6fa;font:1rem/1.65 system-ui;'
        'max-width:46rem;margin:3rem auto;padding:0 1rem}a{color:#f5c542}</style><main><h1>Photograph credits</h1>'
        '<p>Photographs are cropped and resized for the player face cards. The source licences apply to these versions.</p><ul>'
        + rows + '</ul><h2>Soundtrack</h2><p><a href="https://pixabay.com/music/beats-yello-punjab-trap-music-118030/">Yello | Punjab Trap Music</a>'
        ' by kontraa, supplied by the user. Edited into eight game clips under the <a href="https://pixabay.com/service/license-summary/">Pixabay Content License</a>.</p>'
        '<p><a href="/">Return to AUCTION XI</a></p></main></html>', encoding='utf8')
    print('Licensed portraits:', len(credits))
