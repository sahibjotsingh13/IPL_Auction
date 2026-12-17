"""Normalize official IPL release PDFs (pdftotext -layout) and auction pages."""
import html
import json
import math
import re
import subprocess
import sys
import unicodedata
from datetime import date, datetime
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = root / 'data/source'
destination = root / 'data/seasons'

pdfs = {
    2025: 'https://www.iplt20.com/cms/files/jot2qw8s50z1/6E2lO7kLr5D84oVOWK5ObY/528abc7f4c308e5454e22988a2081107/IPL_2025_Auction_List_Nov_19.pdf',
    2026: 'https://www.iplt20.com/cms/files/jot2qw8s50z1/6I7aEzrceYYpeUVi2qZm3/ce1814c9d6d5b2a8e112f45202804884/TATA-IPL-2026-Auction-List-8.12.25.pdf',
    2027: 'https://www.iplt20.com/cms/files/jot2qw8s50z1/1C2rzkzPKzoAooxX6DUxJ2/b633d1609992f6d5e4b1ba340ecf1be2/TATA_IPL_2027_Auction_List_16th_December.pdf',
}
squad_pdfs = {
    2025: 'https://www.iplt20.com/cms/files/jot2qw8s50z1/7a6GEXbjtPPPsKin7AJNcm/8aa5d3365eb6f019ab8226f42713095e/IPL-2025-Retained-Players.pdf',
    2026: 'https://www.iplt20.com/cms/files/jot2qw8s50z1/1LXGg547XOLG4WJIDs5zXj/522255a812aba04723a2557714749115/TATA_IPL_2026_-_Playing_Squad_-_15.11.2025.pdf',
    2027: 'https://www.iplt20.com/cms/files/jot2qw8s50z1/1YiPT45UgZ1olwgjsAjlG4/923c2a85f32a8e6b054a4b553ed98fe0/TATA_IPL_2027_-_Retained_Player_List.pdf',
}
retained_2025 = 'https://www.iplt20.com/news/article/tata-ipl-2025-player-retentions-list-announced'
palette = dict(zip('CSK DC GT KKR LSG MI PBKS RR RCB SRH'.split(),
                   '#f9c63a #3f7edc #7899be #ad79e3 #5fc6db #4e9ded #f55966 #f381c4 #f8404e #ff943c'.split()))
roles = ['BATTER', 'WICKETKEEPER', 'ALL-ROUNDER', 'BOWLER']
# In the same order as the official retention release. I means India.
retained_meta = {
    'CSK': [(0,'I',1),(3,'Sri Lanka',1),(2,'I',1),(2,'I',1),(1,'I',0)],
    'DC': [(2,'I',1),(3,'I',1),(1,'South Africa',1),(1,'I',0)],
    'GT': [(3,'Afghanistan',1),(0,'I',1),(0,'I',1),(2,'I',0),(2,'I',0)],
    'KKR': [(0,'I',1),(3,'I',1),(2,'West Indies',1),(2,'West Indies',1),(3,'I',0),(2,'I',0)],
    'LSG': [(1,'West Indies',1),(3,'I',1),(3,'I',1),(3,'I',0),(0,'I',0)],
    'MI': [(3,'I',1),(0,'I',1),(2,'I',1),(0,'I',1),(0,'I',1)],
    'PBKS': [(0,'I',0),(1,'I',0)],
    'RR': [(1,'I',1),(0,'I',1),(2,'I',1),(1,'I',1),(0,'West Indies',1),(3,'I',0)],
    'RCB': [(0,'I',1),(0,'I',1),(3,'I',0)],
    'SRH': [(3,'Australia',1),(2,'I',1),(2,'I',1),(1,'South Africa',1),(0,'Australia',1)],
}

def payload(path):
    page = path.read_text(encoding='utf8')
    return ''.join(json.loads(match) for match in re.findall(r'self\.\s*__next_f\.push\(\[1,("(?:\\.|[^"\\])*")\]\)', page))

def array(page, name):
    marker = re.search(r'"' + name + r'":(?=\[)', page)
    assert marker, name
    return json.JSONDecoder().raw_decode(page[marker.end():])[0]

def key(name):
    return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', name.casefold()))

def lakh(crore):
    return round(crore * 100)

def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf8')

def fetch():
    source.mkdir(parents=True, exist_ok=True)
    def download(url, local):
        subprocess.run(['curl', '-fLsS', '--max-time', '40', url, '-o', str(local)], check=True)
    for kind, documents in [('auction', pdfs), ('squad', squad_pdfs)]:
        for year, url in documents.items():
            base = source / f'{year}-{kind}'
            download(url, base.with_suffix('.pdf'))
            subprocess.run(['pdftotext', '-layout', str(base.with_suffix('.pdf')), str(base.with_suffix('.txt'))], check=True)
    for year in pdfs:
        download(f'https://www.iplt20.com/auction/{year}/sold', source / f'{year}-sold.html')
    download(retained_2025, source / '2025-retained.html')

def import_pool(year):
    rows = []
    page = (source / f'{year}-auction.txt').read_text(encoding='utf8')
    auction_day = date(year - 1, 11 if year == 2025 else 12, 24 if year == 2025 else 16)
    centers = []
    for line in page.splitlines():
        if 'Test caps' in line:
            starts = [m.start() for m in re.finditer(r'Test caps|ODI caps|T20 caps|\bIPL\b', line)][:4]
            centers = [start + (2 if i < 3 else 0) for i, start in enumerate(starts)]
        if not re.match(r'^\s*\d+\s+\d+\s+\w', line):
            continue
        match = re.match(r'^\s*(\d+)\s+(\d+)\s+(\w+)\s+(.*?)\s+(\d{2}/\d{2}/\d{4})\s+(\d+)\s+(BATTER|BOWLER|WICKETKEEPER|ALL-ROUNDER)\s+(RHB|LHB|-)\s*(.*?)(?:\s{2,}|(?=\b(?:Capped|Uncapped|Associate)\b)).*?\b(Capped|Uncapped|Associate)\s+(\d+)(?:\s+(.*?))?\s*$', line)
        assert match, line
        serial, set_number, set_name, names, dob, age, role, hand, bowling, status, price, tail = match.groups()
        chunks = re.split(r'\s{2,}', names)
        assert 3 <= len(chunks) <= 4, (line, chunks)
        first, last, country = chunks[:3]
        base = int(price)
        test, odi, t20, ipl = [next((int(token.group()) for token in re.finditer(r'\b\d+\b', line)
            if abs(token.start() - center) <= 2), None) for center in centers]
        assert all(value is None or 0 <= value <= maximum for value, maximum in zip((test,odi,t20,ipl),(210,500,220,320)))
        birth = datetime.strptime(dob, '%d/%m/%Y').date()
        actual_age = auction_day.year - birth.year - ((auction_day.month, auction_day.day) < (birth.month, birth.day))
        # Game-only rating uses the published pre-auction reserve tier and experience.
        experience = min(9, math.sqrt((ipl or 0) * .55 + (t20 or 0) * .36 + (test or 0) * .07 + (odi or 0) * .07))
        rating = min(97, round(53 + 21 * math.log(base / 30) / math.log(200 / 30) + (7 if status == 'Capped' else 0) + (5 if set_name in ('M1', 'M2') else 0) + experience))
        rtm = tail if year == 2025 and tail in palette else None
        rows.append(dict(id=f'{year}-{serial}', name=f'{first} {last}', country=country, role=role,
                         status=status, base=base, set=set_name, setNumber=int(set_number), dob=dob,
                         age=actual_age, publishedAge=int(age), rating=rating, rtm=rtm, hand=hand if hand != '-' else None,
                         testCaps=test, odiCaps=odi, t20Caps=t20, ipl=ipl,
                         bowling=bowling.strip() if re.match(r'^(RIGHT|LEFT)\b', bowling) else None))
    assert len({row['id'] for row in rows}) == len(rows)
    assert len({(key(row['name']), row['dob']) for row in rows}) == len(rows)
    return rows

def retentions(path, teams):
    paragraphs = re.findall(r'<p[^>]*>(.*?)</p>', path.read_text(encoding='utf8'), re.S)
    cleaned = [html.unescape(re.sub(r'<[^>]+>', '', paragraph)).strip() for paragraph in paragraphs]
    return {team['shortName']: next((line.split(':', 1)[1].strip(' .').split(', ') for line in cleaned if line.startswith(team['name'] + ':')), []) for team in teams}

def opening_squads(year):
    teams = {}
    codes = list(palette)
    lines = (source / f'{year}-squad.txt').read_text(encoding='utf8').splitlines()
    headers = [i for i, line in enumerate(lines) if line.count('Player') == 5 and re.search('Salary|Deduction', line)]
    for page, header in enumerate(headers):
        ends = [match.end() for match in re.finditer('Salary|Deduction', lines[header])]
        for offset, end in enumerate(ends):
            begin = ends[offset - 1] if offset else 0
            squad = {}
            for line in lines[header + 1:]:
                if 'No of Players' in line: break
                match = re.fullmatch(r'\s*(\*?)\s*(.+?)\s+(\d+)\s*', line[begin:end])
                if match:
                    star, name, salary = match.groups()
                    name = re.sub(r'\s*\(T\)$', '', name)
                    squad[name] = (bool(star), int(salary))
            teams[codes[page * 5 + offset]] = squad
    if year == 2027:
        for code, player in [('CSK', 'Liam Livingstone'), ('LSG', 'Mitchell Marsh'), ('PBKS', 'Marco Jansen')]:
            del teams[code][player]
        shedge = teams['PBKS'].pop('Suryansh Shedge')
        brar = teams['GT'].pop('Gurnoor Singh Brar')
        teams['PBKS']['Gurnoor Singh Brar'] = brar
        teams['GT']['Suryansh Shedge'] = shedge
    return teams

def opening_meta(name, overseas, salary, lookup):
    aliases = {'mdshami':'mohammadshami','mohammedshami':'mohammadshami', 'rasikhdar':'rasikhsalam',
        'rasikhdarsalam':'rasikhsalam','syedkhaleelahmed':'khaleelahmed','yashaswijaiswal':'yashasvijaiswal',
        'vaibhavsooryavanshi':'vaibhavsuryavanshi','lhuandretpretorius':'lhuandrepretorius',
        'lhuandrepretorius':'lhuandrépretorius','lungisaningidi':'lungingidi','mohdarshadkhan':'arshadkhan',
        'rsai kishore':'saikishore','krainsfuletra':'krainsfuletra','smaranravichandaran':'ravichandransmaran'}
    normalized = key(name)
    found = lookup.get(normalized) or lookup.get(key(aliases.get(normalized, '')))
    if found:
        return {field: found.get(field) for field in ('country', 'role', 'status', 'hand', 'bowling', 'rating')}
    if normalized in manual:
        role, hand, country, style = manual[normalized]
        return dict(country=country, role=roles[role], status=None, hand=hand, bowling=style,
                    rating=min(94, 57+round(10*math.log10(max(30,salary)/30))))
    return dict(country='Overseas' if overseas else 'India', role=None, status=None, hand=None, bowling=None, rating=60)

manual = {
    'digveshrathi': (3,'RHB','India','RIGHT ARM Leg Spin'),
    'manimaransiddharth': (3,'LHB','India','LEFT ARM Slow Orthodox'),
    'shahbazahmed': (2,'LHB','India','LEFT ARM Slow Orthodox'),
    'raghusharma': (3,'RHB','India','RIGHT ARM Leg Spin'),
    'tilakverma': (0,'LHB','India','RIGHT ARM Off Spin'),
    'mitchowen': (2,'RHB','Australia','RIGHT ARM Medium'),
    'lhuandrepretorius': (1,'LHB','South Africa',None),
    'lhuandrepretorious': (1,'LHB','South Africa',None),
    'smaranravichandaran': (0,'LHB','India',None),
    'khaleelahmed': (3,'RHB','India','LEFT ARM Fast Medium'),
}

retained_bowling_2025 = {
    'matheeshapathirana': 'RIGHT ARM Fast', 'shivamdube': 'RIGHT ARM Medium',
    'ravindrajadeja': 'LEFT ARM Slow Orthodox', 'axarpatel': 'LEFT ARM Slow Orthodox',
    'kuldeepyadav': 'LEFT ARM Slow Unorthodox', 'rashidkhan': 'RIGHT ARM Leg Spin',
    'rahultewatia': 'RIGHT ARM Leg Spin', 'varunchakaravarthy': 'RIGHT ARM Leg Spin',
    'sunilnarine': 'RIGHT ARM Off Spin', 'andrerussell': 'RIGHT ARM Fast Medium',
    'harshitrana': 'RIGHT ARM Fast', 'ramandeepsingh': 'RIGHT ARM Medium',
    'ravibishnoi': 'RIGHT ARM Leg Spin', 'mayankyadav': 'RIGHT ARM Fast',
    'mohsinkhan': 'LEFT ARM Fast Medium', 'jaspritbumrah': 'RIGHT ARM Fast',
    'hardikpandya': 'RIGHT ARM Fast Medium', 'sandeepsharma': 'RIGHT ARM Medium',
    'yashdayal': 'LEFT ARM Medium Fast', 'patcummins': 'RIGHT ARM Fast',
    'abhisheksharma': 'LEFT ARM Slow Orthodox', 'nitishkumarreddy': 'RIGHT ARM Medium Fast',
}
left_handed_2025 = set('shivamdube ravindrajadeja axarpatel abhishekporel saisudharsan rahultewatia rinkusingh sunilnarine nicholaspooran mohsinkhan tilakvarma yashasvijaiswal shimronhetmyer yashdayal abhisheksharma travishead'.split())

def import_year(year, announced, expected, sold_count):
    players = import_pool(year)
    assert len(players) == expected
    sold_page = payload(source / f'{year}-sold.html')
    sold = array(sold_page, 'soldPlayers')
    assert len(sold) == sold_count
    teams_raw = array(sold_page, 'teams')
    assert len(teams_raw) == 10
    names = retentions(source / f'{year}-retained.html', teams_raw) if year == 2025 else {}
    roster = opening_squads(year)
    teams = []
    for item in teams_raw:
        code = item['shortName']
        if year != 2025:
            lookup = {}
            for previous in range(2025, year):
                data = json.loads((destination / f'{previous}.json').read_text(encoding='utf8'))
                lookup.update((key(player['name']), player) for player in data['players'])
                lookup.update((key(player['name']), player) for team in data['teams'] for player in team['retained'] if player['role'])
            players_open = []
            for i, (name, (overseas, salary)) in enumerate(roster[code].items()):
                meta = opening_meta(name, overseas, salary, lookup)
                if (meta['country'] != 'India') != overseas:
                    meta['country'] = 'Overseas' if overseas else 'India'
                players_open.append(dict(id=f'{year}-{code}-{i}', name=name, salary=salary, overseas=overseas, **meta))
            assert len(players_open) == item['totalPlayers']-item['playersBought'], (year, code, len(players_open), [person['name'] for person in players_open], item)
            teams.append(dict(id=code, name=item['name'], color=palette[code],
                              purse=lakh(item['purseTotal']-item['retainedSpent']), retained=players_open))
            continue
        crew = names[code]
        assert len(crew) == len(retained_meta[code])
        retained = []
        for i, (name, (role, country, capped)) in enumerate(zip(crew, retained_meta[code])):
            contract_name = {'Tilak Varma': 'Tilak Verma', 'Yashasvi Jaiswal': 'Yashaswi Jaiswal'}.get(name, name)
            overseas, salary = roster[code][contract_name]
            assert overseas == (country != 'I')
            rating = min(96, round((74 if capped else 65) + 10 * math.log10(salary / 100)))
            retained.append(dict(id=f'{year}-{code}-{i}', name=name, role=roles[role], country='India' if country == 'I' else country,
                                 status='Capped' if capped else 'Uncapped', rating=rating, salary=salary,
                                 hand='LHB' if key(name) in left_handed_2025 else 'RHB', bowling=retained_bowling_2025.get(key(name))))
        capped = sum(player['status'] == 'Capped' for player in retained)
        rtm = dict(total=6-len(retained), capped=5-capped, uncapped=2-len(retained)+capped)
        teams.append(dict(id=code, name=item['name'], color=palette[code],
                          purse=lakh(item['purseTotal']-item['retainedSpent']), rtm=rtm, retained=retained))
    if year == 2025:
        assert sum(len(team['retained']) for team in teams) == 46
        assert sum(team['purse'] for team in teams) == 64150
    rated = sorted(players + [player for team in teams for player in team['retained']], key=lambda p: -p['rating'])
    rank = 0
    previous_rating = None
    for position, player in enumerate(rated, 1):
        if player['rating'] != previous_rating:
            rank = position
            previous_rating = player['rating']
        player['overallRank'] = rank
    aliases = {
        'vaibhavsooryavanshi': 'vaibhavsuryavanshi',
        'mohammedsiraj': 'mohammadsiraj',
        'mohammedshami': 'mohammadshami',
    }
    by_name = {key(player['name']): player for player in players}
    historical = []
    for item in sold:
        normalized = key(item['displayName'])
        player = by_name.get(normalized) or by_name.get(aliases.get(normalized))
        if player and year == 2025:
            assert player['base'] == lakh(item['basePrice']), (player, item['basePrice'])
            # The results feed corrects role miscategorizations in the original PDF.
            player['role'] = item['role'].upper().replace('WICKET KEEPER', 'WICKETKEEPER').replace('ALL ROUNDER','ALL-ROUNDER')
        historical.append(dict(playerId=player['id'] if player else None, name=item['displayName'],
                               team=item['soldTeam']['shortName'], price=lakh(item['winningBid']), rtm=item.get('rtmUsed', False)))
    missing_links = [item['name'] for item in historical if not item['playerId']]
    unknown = [player['name'] for team in teams for player in team['retained'] if not player['role']]
    rules = dict(min=18, max=25, overseas=8, xiOverseas=4, floor=30, increments=[[100,5],[200,10],[500,20],[100000,25]])
    write(destination / f'{year}.json', dict(year=year, rules=rules, teams=teams, players=players,
                                            historical=dict(sold=historical, unresolvedSoldNames=missing_links)))
    missing = ([] if not missing_links else ['some result-name links']) + ['called vs. uncalled unsold players', 'full pre-auction statistics']
    if unknown: missing.append(f'role metadata for {len(unknown)} retained players')
    print(year, 'pool', len(players), 'sold', len(sold), 'unmatched', missing_links, 'roles missing', unknown)
    return dict(year=year, format='Mega' if year == 2025 else 'Mini', playable=True,
                validation='Verified opening squad counts and auction list',
                poolComplete=True, retentionComplete=True, announcedCount=announced, expectedCount=expected,
                actualCount=len(players), teamCount=len(teams_raw), missing=missing,
                summary=f'{len(players)} published auction players. {len(sold)} official historical sales.',
                sources=[pdfs[year], f'https://www.iplt20.com/auction/{year}/sold',
                         f'https://www.iplt20.com/news/article/tata-ipl-{year}-player-auction-list-announced',
                         squad_pdfs[year],
                         'https://www.iplt20.com/news/article/ipl-governing-council-announces-tata-ipl-player-regulations-2025-27'])

if __name__ == '__main__':
    if '--fetch' in sys.argv: fetch()
    destination.mkdir(parents=True, exist_ok=True)
    seasons = [import_year(2025,574,577,182), import_year(2026,350,369,77), import_year(2027,282,295,68)]
    write(root / 'data/manifest.json', sorted(seasons, key=lambda item: item['year'], reverse=True))
