import json, pathlib
p = pathlib.Path(r'C:\Users\lachi\OneDrive\Desktop\TechnoPlus\public\data\seed.json')
d = json.loads(p.read_text(encoding='utf-8'))
n = 0
for prod in d['products']:
    for im in prod.get('images', []):
        for k in ('path_thumb', 'path_large'):
            if im.get(k, '').startswith('assets/'):
                im[k] = '/' + im[k]
                n += 1
p.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8')
print('fixed', n)
