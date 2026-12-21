#!/usr/bin/env python3
"""
将《洛阳让我拿拿味.xlsx》等 WPS/Excel 共享美食表解析为科小喵标准 JSON 与压缩 WebP 实拍图。
用法：
  python scripts/import-food-xlsx.py "d:\\Data\\Downloads\\mi share\\洛阳让我拿拿味.xlsx"
也支持后端控制台直接调用（通过 --json-out 和 --photo-dir 指定输出路径）。
"""
import argparse
import hashlib
import io
import json
import os
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

try:
    from PIL import Image, ImageOps
except ImportError:
    Image = None
    ImageOps = None

NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
NS_XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing'
NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main'

DISPIMG_RE = re.compile(r'DISPIMG\("([^"]+)"', re.I)

# 预置校内食堂常见窗口（后续可在服务器控制台自由增删改）
BUILTIN_CANTEEN_ITEMS = [
    {
        'id': 'canteen-jiayuan-1',
        'name': '嘉园餐厅 · 瓦香鸡 / 黄焖鸡',
        'category': 'canteen',
        'area': '开元 · 嘉园',
        'campus': 'kaiyuan',
        'price': '12-16元',
        'recommend': '经典黄焖鸡配米饭，汤汁拌饭很香',
        'taste': '微辣/不辣可选',
        'spicy': 'optional',
        'reviews': ['出餐快，下课冲过去基本不用排太久'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-jiayuan-2',
        'name': '嘉园餐厅 · 麻辣香锅 / 麻辣烫',
        'category': 'canteen',
        'area': '开元 · 嘉园',
        'campus': 'kaiyuan',
        'price': '13-20元',
        'recommend': '自选素荤称重，骨汤/番茄/麻辣底料',
        'taste': '不辣到重辣可选',
        'spicy': 'optional',
        'reviews': ['冬天来一碗热乎骨汤麻辣烫很舒服'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-jiayuan-3',
        'name': '嘉园餐厅 · 铁板烤肉拌饭',
        'category': 'canteen',
        'area': '开元 · 嘉园',
        'campus': 'kaiyuan',
        'price': '11-15元',
        'recommend': '脆皮鸡/烤肉双拼，加沙拉酱和千岛酱',
        'taste': '咸香不辣',
        'spicy': 'mild',
        'reviews': ['份量足，性价比很高'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-jiayuan-4',
        'name': '嘉园餐厅 · 兰州牛肉拉面 / 刀削面',
        'category': 'canteen',
        'area': '开元 · 嘉园',
        'campus': 'kaiyuan',
        'price': '9-13元',
        'recommend': '现拉牛肉面、番茄鸡蛋刀削面',
        'taste': '清淡/可加辣子',
        'spicy': 'mild',
        'reviews': ['不想吃米饭时的稳妥选择'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-jiayuan-5',
        'name': '嘉园餐厅 · 自选快餐 / 盖浇饭',
        'category': 'canteen',
        'area': '开元 · 嘉园',
        'campus': 'kaiyuan',
        'price': '10-14元',
        'recommend': '两荤一素或现炒盖浇饭',
        'taste': '家常口味',
        'spicy': 'optional',
        'reviews': ['菜品选择多，赶早八/午课最省时间'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-jingyuan-1',
        'name': '菁园餐厅 · 隆江猪脚饭 / 卤肉饭',
        'category': 'canteen',
        'area': '开元 · 菁园',
        'campus': 'kaiyuan',
        'price': '13-16元',
        'recommend': '软糯猪脚配卤蛋和酸菜',
        'taste': '酱香不辣',
        'spicy': 'mild',
        'reviews': ['肥而不腻，配免费例汤很下饭'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-jingyuan-2',
        'name': '菁园餐厅 · 石锅拌饭 / 肥牛饭',
        'category': 'canteen',
        'area': '开元 · 菁园',
        'campus': 'kaiyuan',
        'price': '12-16元',
        'recommend': '滋滋锅巴配韩式甜辣酱或黑椒汁',
        'taste': '甜辣/黑椒不辣',
        'spicy': 'optional',
        'reviews': ['锅巴很香，记得拌匀趁热吃'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-jingyuan-3',
        'name': '菁园餐厅 · 柳州螺蛳粉 / 酸辣粉',
        'category': 'canteen',
        'area': '开元 · 菁园',
        'campus': 'kaiyuan',
        'price': '11-15元',
        'recommend': '加炸蛋和豆泡，酸笋过瘾',
        'taste': '酸辣重口',
        'spicy': 'spicy',
        'reviews': ['想吃重口嗦粉时的头号选择'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-jingyuan-4',
        'name': '菁园餐厅 · 现包水饺 / 鲜肉馄饨',
        'category': 'canteen',
        'area': '开元 · 菁园',
        'campus': 'kaiyuan',
        'price': '9-13元',
        'recommend': '玉米鲜肉饺子、紫菜虾皮小馄饨',
        'taste': '清淡不辣',
        'spicy': 'mild',
        'reviews': ['胃口一般或者晚饭不想吃太油时的好选择'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-qianyuan-1',
        'name': '乾园餐厅 · 铁板炒饭 / 蛋包饭',
        'category': 'canteen',
        'area': '开元 · 乾园',
        'campus': 'kaiyuan',
        'price': '10-14元',
        'recommend': '黑椒牛柳炒饭、番茄蛋包饭',
        'taste': '咸香不辣',
        'spicy': 'mild',
        'reviews': ['锅气足，加烤肠更满足'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-qianyuan-2',
        'name': '乾园餐厅 · 烤盘饭 / 滑蛋饭',
        'category': 'canteen',
        'area': '开元 · 乾园',
        'campus': 'kaiyuan',
        'price': '12-16元',
        'recommend': '照烧鸡排滑蛋饭、黑椒鸡柳烤盘饭',
        'taste': '咸甜不辣',
        'spicy': 'mild',
        'reviews': ['滑蛋嫩嫩的，不吃辣同学友好'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-qianyuan-3',
        'name': '乾园餐厅 · 轻食沙拉 / 荞麦面',
        'category': 'canteen',
        'area': '开元 · 乾园',
        'campus': 'kaiyuan',
        'price': '12-18元',
        'recommend': '鸡胸肉能量碗、油醋汁荞麦冷面',
        'taste': '清淡低脂',
        'spicy': 'mild',
        'reviews': ['减脂期不想自己备餐可以直接冲'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-xiyuan-1',
        'name': '西苑食堂 · 经典盖浇饭 / 烩面',
        'category': 'canteen',
        'area': '西苑食堂',
        'campus': 'xiyuan',
        'price': '10-14元',
        'recommend': '西红柿鸡蛋盖饭、热乎羊肉烩面',
        'taste': '家常不辣',
        'spicy': 'mild',
        'reviews': ['西苑老牌稳妥窗口，实惠管饱'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-xiyuan-2',
        'name': '西苑食堂 · 麻辣烫 / 铁板烧',
        'category': 'canteen',
        'area': '西苑食堂',
        'campus': 'xiyuan',
        'price': '12-18元',
        'recommend': '麻酱麻辣烫、铁板鱿鱼/鸡柳饭',
        'taste': '辣度自选',
        'spicy': 'optional',
        'reviews': ['下课顺路解决晚饭非常方便'],
        'photos': [],
        'source': 'canteen',
    },
    {
        'id': 'canteen-xiyuan-3',
        'name': '西苑食堂 · 瓦罐汤 / 拌粉',
        'category': 'canteen',
        'area': '西苑食堂',
        'campus': 'xiyuan',
        'price': '11-15元',
        'recommend': '排骨玉米瓦罐汤配南昌拌粉',
        'taste': '鲜香/微辣可选',
        'spicy': 'optional',
        'reviews': ['喝汤配粉很舒服'],
        'photos': [],
        'source': 'canteen',
    },
]


def col_letters_to_index(ref: str) -> int:
    letters = ''.join(ch for ch in ref if ch.isalpha()).upper()
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord('A') + 1)
    return max(0, idx - 1)


def clean_text(s: str) -> str:
    if not s:
        return ''
    s = s.replace('\r\n', '\n').replace('\r', '\n')
    s = re.sub(r'[ \t]+', ' ', s)
    s = re.sub(r'\n{3,}', '\n\n', s)
    return s.strip()


def infer_area(address: str, default_area: str = '洛阳周边') -> str:
    text = address or ''
    for kw, label in [
        ('龙翔', '龙翔街'),
        ('洛宜', '洛宜路'),
        ('学子', '学子街'),
        ('泉舜', '泉舜/正大'),
        ('正大', '泉舜/正大'),
        ('宝龙', '宝龙/洛龙'),
        ('万达', '万达/涧西'),
        ('涧西', '涧西'),
        ('老城', '老城/西工'),
        ('西工', '老城/西工'),
        ('洛龙', '洛龙周边'),
        ('嘉园', '开元 · 嘉园'),
        ('菁园', '开元 · 菁园'),
        ('乾园', '开元 · 乾园'),
        ('西苑', '西苑周边'),
        ('美团', '外卖平台'),
        ('京东', '外卖平台'),
        ('淘宝', '外卖平台'),
        ('饿了么', '外卖平台'),
    ]:
        if kw in text:
            return label
    return default_area


def infer_spicy(taste: str, recommend: str = '') -> str:
    txt = f'{taste} {recommend}'
    if any(k in txt for k in ['不辣', '甜', '清淡', '偏咸', '奶', '酸甜', '原味', '番茄', '不吃辣']):
        if any(k in txt for k in ['可加辣', '微辣', '可选', '鸳鸯', '加辣', '自选']):
            return 'optional'
        if any(k in txt for k in ['爆辣', '重辣', '很辣', '巨辣', '变态辣']):
            return 'spicy'
        return 'mild'
    if any(k in txt for k in ['可选', '可加辣', '微辣', '自选', '鸳鸯']):
        return 'optional'
    if any(k in txt for k in ['辣', '麻', '火鸡面', '螺蛳粉', '川', '湘', '江西', '泡椒']):
        return 'spicy'
    return 'optional'


def make_id(prefix: str, seed: str) -> str:
    h = hashlib.md5(seed.encode('utf-8')).hexdigest()[:8]
    return f'{prefix}-{h}'


def parse_xlsx(xlsx_path: str, photo_dir: str, photo_url_prefix: str = '/food-photos'):
    items = list(BUILTIN_CANTEEN_ITEMS)
    exported_photos = {}
    photo_bytes_total = 0

    os.makedirs(photo_dir, exist_ok=True)

    with zipfile.ZipFile(xlsx_path) as z:
        names = set(z.namelist())
        # 1. Shared strings
        sst = []
        if 'xl/sharedStrings.xml' in names:
            root = ET.fromstring(z.read('xl/sharedStrings.xml'))
            for si in root.findall(f'{{{NS_MAIN}}}si'):
                sst.append(''.join(t.text or '' for t in si.iter(f'{{{NS_MAIN}}}t')))

        # 2. Image ID -> media file path mapping
        id_to_media = {}
        if 'xl/cellimages.xml' in names and 'xl/_rels/cellimages.xml.rels' in names:
            rels_root = ET.fromstring(z.read('xl/_rels/cellimages.xml.rels'))
            rid_to_target = {}
            for rel in rels_root:
                rid = rel.attrib.get('Id')
                target = rel.attrib.get('Target')
                if rid and target:
                    rid_to_target[rid] = f'xl/{target.lstrip("/")}'
            ci_root = ET.fromstring(z.read('xl/cellimages.xml'))
            for pic in ci_root.iter(f'{{{NS_XDR}}}pic'):
                cnv = pic.find(f'.//{{{NS_XDR}}}cNvPr')
                blip = pic.find(f'.//{{{NS_A}}}blip')
                if cnv is not None and blip is not None:
                    img_id = cnv.attrib.get('name', '').strip()
                    rid = blip.attrib.get(f'{{{NS_REL}}}embed', '').strip()
                    if img_id and rid in rid_to_target:
                        id_to_media[img_id] = rid_to_target[rid]

        def export_photo(img_id: str) -> str:
            nonlocal photo_bytes_total
            if img_id in exported_photos:
                return exported_photos[img_id]
            media_path = id_to_media.get(img_id)
            if not media_path or media_path not in names:
                return ''
            raw = z.read(media_path)
            short = hashlib.md5(img_id.encode('utf-8')).hexdigest()[:10]
            if Image is not None:
                try:
                    im = Image.open(io.BytesIO(raw))
                    if ImageOps is not None:
                        im = ImageOps.exif_transpose(im)
                    if im.mode not in ('RGB', 'RGBA'):
                        im = im.convert('RGB')
                    max_side = 680
                    if max(im.size) > max_side:
                        im.thumbnail((max_side, max_side), Image.LANCZOS)
                    out_name = f'food-{short}.webp'
                    out_path = os.path.join(photo_dir, out_name)
                    try:
                        im.save(out_path, 'WEBP', quality=72, method=4)
                    except Exception:
                        out_name = f'food-{short}.jpg'
                        out_path = os.path.join(photo_dir, out_name)
                        im.convert('RGB').save(out_path, 'JPEG', quality=76, optimize=True)
                    photo_bytes_total += os.path.getsize(out_path)
                    url = f'{photo_url_prefix.rstrip("/")}/{out_name}'
                    exported_photos[img_id] = url
                    return url
                except Exception as e:
                    print(f'[warn] failed to compress {img_id}: {e}', file=sys.stderr)
            out_name = f'food-{short}.jpg'
            out_path = os.path.join(photo_dir, out_name)
            with open(out_path, 'wb') as f:
                f.write(raw)
            photo_bytes_total += os.path.getsize(out_path)
            url = f'{photo_url_prefix.rstrip("/")}/{out_name}'
            exported_photos[img_id] = url
            return url

        # 3. Workbook sheets
        wb = ET.fromstring(z.read('xl/workbook.xml'))
        sheet_names = [sh.attrib.get('name', '').strip() for sh in wb.findall(f'.//{{{NS_MAIN}}}sheet')]

        def read_sheet_rows(idx: int):
            sname = f'xl/worksheets/sheet{idx}.xml'
            if sname not in names:
                return []
            sroot = ET.fromstring(z.read(sname))
            parsed_rows = []
            for r in sroot.findall(f'.//{{{NS_MAIN}}}row'):
                row_map = {}
                max_col = -1
                for c in r.findall(f'{{{NS_MAIN}}}c'):
                    col = col_letters_to_index(c.attrib.get('r', 'A1'))
                    max_col = max(max_col, col)
                    t = c.attrib.get('t')
                    v = c.find(f'{{{NS_MAIN}}}v')
                    f_el = c.find(f'{{{NS_MAIN}}}f')
                    val = ''
                    if f_el is not None and f_el.text and 'DISPIMG' in f_el.text:
                        val = f'={f_el.text}'
                    elif v is None:
                        is_el = c.find(f'{{{NS_MAIN}}}is')
                        if is_el is not None:
                            val = ''.join(x.text or '' for x in is_el.iter(f'{{{NS_MAIN}}}t'))
                    elif t == 's':
                        try:
                            val = sst[int(v.text)]
                        except Exception:
                            val = v.text or ''
                    else:
                        val = v.text or ''
                    row_map[col] = val.strip()
                if max_col < 0:
                    continue
                arr = [row_map.get(i, '') for i in range(max_col + 1)]
                parsed_rows.append(arr)
            return parsed_rows

        def extract_row_photos(cells):
            urls = []
            cleaned = []
            for cell in cells:
                matches = DISPIMG_RE.findall(cell)
                if matches:
                    for mid in matches:
                        u = export_photo(mid)
                        if u and u not in urls:
                            urls.append(u)
                    # Strip formula text if only formula
                    rem = re.sub(r'=?_xlfn\.DISPIMG\([^)]+\)|=?DISPIMG\([^)]+\)', '', cell).strip()
                    cleaned.append(clean_text(rem))
                else:
                    cleaned.append(clean_text(cell))
            return cleaned, urls

        seen_keys = set()

        for s_idx, sname in enumerate(sheet_names, 1):
            rows = read_sheet_rows(s_idx)
            if not rows:
                continue

            # 标准多列表：美味 / 外卖 / 猎奇榜单
            if sname in ('美味', '外卖', '猎奇榜单'):
                cat = 'offcampus' if sname == '美味' else ('delivery' if sname == '外卖' else 'quirky')
                start_row = 0
                for i, r in enumerate(rows[:10]):
                    joined = ' '.join(r)
                    if '美食（店名）' in joined or '店名' in joined:
                        start_row = i + 1
                        break
                for r in rows[start_row:]:
                    cells, photos = extract_row_photos(r)
                    name = cells[0] if len(cells) > 0 else ''
                    if not name or name in ('美食（店名）', '店名') or name.startswith('欢迎各位') or name.startswith('分享漂亮饭'):
                        continue
                    addr = cells[1] if len(cells) > 1 else ''
                    if sname == '猎奇榜单':
                        price = ''
                        recommend = cells[2] if len(cells) > 2 else ''
                        extra_desc = cells[3] if len(cells) > 3 else ''
                        if extra_desc:
                            recommend = f'{recommend}\n{extra_desc}'.strip()
                        taste = cells[4] if len(cells) > 4 else ''
                        reviews = [c for c in cells[5:] if c]
                    else:
                        price = cells[2] if len(cells) > 2 else ''
                        recommend = cells[3] if len(cells) > 3 else ''
                        taste = cells[4] if len(cells) > 4 else ''
                        reviews = [c for c in cells[5:] if c]
                    dedup_key = f'{cat}:{name}:{addr}'
                    if dedup_key in seen_keys:
                        continue
                    seen_keys.add(dedup_key)
                    items.append({
                        'id': make_id(cat, dedup_key),
                        'name': name,
                        'category': cat,
                        'area': infer_area(addr, '外卖平台' if cat == 'delivery' else '洛阳周边'),
                        'address': addr,
                        'campus': 'both',
                        'price': price,
                        'recommend': recommend,
                        'taste': taste,
                        'spicy': infer_spicy(taste, recommend),
                        'reviews': reviews,
                        'photos': photos,
                        'source': f'xlsx:{sname}',
                    })

            elif sname == '奶茶':
                start_row = 0
                for i, r in enumerate(rows[:6]):
                    joined = ' '.join(r)
                    if '店名' in joined or '品牌' in joined or '奶茶' in joined and len([x for x in r if x]) >= 3:
                        start_row = i + 1
                        break
                for r in rows[start_row:]:
                    cells, photos = extract_row_photos(r)
                    non_empty = [c for c in cells if c]
                    if not non_empty:
                        continue
                    brand = cells[0] if len(cells) > 0 else ''
                    if not brand or brand.startswith('欢迎') or brand.startswith('分享') or '店名' in brand:
                        continue
                    drink = cells[1] if len(cells) > 1 else ''
                    price = cells[2] if len(cells) > 2 else ''
                    desc = cells[3] if len(cells) > 3 else ''
                    reviews = [c for c in cells[4:] if c]
                    title = f'{brand} · {drink}' if drink and drink not in brand else brand
                    dedup_key = f'drink:{title}'
                    if dedup_key in seen_keys:
                        continue
                    seen_keys.add(dedup_key)
                    items.append({
                        'id': make_id('drink', dedup_key),
                        'name': title,
                        'category': 'drink',
                        'area': '奶茶饮品',
                        'address': brand,
                        'campus': 'both',
                        'price': price,
                        'recommend': desc,
                        'taste': '甜饮/不辣',
                        'spicy': 'mild',
                        'reviews': reviews,
                        'photos': photos,
                        'source': f'xlsx:{sname}',
                    })

            elif sname == '想吃一直没吃':
                for r in rows:
                    cells, photos = extract_row_photos(r)
                    name = cells[0] if len(cells) > 0 else ''
                    if not name or name.startswith('吃过的') or name.startswith('欢迎'):
                        continue
                    sub = cells[1] if len(cells) > 1 else ''
                    price = cells[2] if len(cells) > 2 else ''
                    reviews = [c for c in cells[3:] if c and '吃过的在后面打对号' not in c]
                    title = f'{name}（{sub}）' if sub and len(sub) <= 10 else name
                    dedup_key = f'wishlist:{title}'
                    if dedup_key in seen_keys:
                        continue
                    seen_keys.add(dedup_key)
                    items.append({
                        'id': make_id('wish', dedup_key),
                        'name': title,
                        'category': 'wishlist',
                        'area': infer_area(name, '宝藏待探'),
                        'address': '',
                        'campus': 'both',
                        'price': price,
                        'recommend': reviews[0] if reviews else '同学种草清单，等你去探店！',
                        'taste': '',
                        'spicy': infer_spicy(' '.join(reviews)),
                        'reviews': reviews[1:] if len(reviews) > 1 else [],
                        'photos': photos,
                        'source': f'xlsx:{sname}',
                    })

            elif sname == '独家料理':
                for r in rows:
                    cells, photos = extract_row_photos(r)
                    recipe = cells[0] if len(cells) > 0 else ''
                    author = cells[1] if len(cells) > 1 else ''
                    if not recipe or recipe in ('自制美食', '吃法'):
                        continue
                    short_title = recipe[:16].rstrip('，。、12345.') + ('…' if len(recipe) > 16 else '')
                    title = f'{author}的独家料理' if author else short_title
                    dedup_key = f'diy:{recipe[:30]}'
                    if dedup_key in seen_keys:
                        continue
                    seen_keys.add(dedup_key)
                    items.append({
                        'id': make_id('diy', dedup_key),
                        'name': title,
                        'category': 'diy',
                        'area': '宿舍自制',
                        'address': f'配方提供：{author}' if author else '宿舍自制',
                        'campus': 'both',
                        'price': '自备食材',
                        'recommend': recipe,
                        'taste': '同学私房搭配',
                        'spicy': infer_spicy(recipe),
                        'reviews': [],
                        'photos': photos,
                        'source': f'xlsx:{sname}',
                    })

            elif sname == '夏天要吃冰淇淋':
                for r in rows:
                    cells, photos = extract_row_photos(r)
                    name = cells[0] if len(cells) > 0 else ''
                    if not name or name in ('冰淇凌', '冰淇淋'):
                        continue
                    desc = ' · '.join(c for c in cells[1:] if c)
                    dedup_key = f'dessert:{name}'
                    if dedup_key in seen_keys:
                        continue
                    seen_keys.add(dedup_key)
                    items.append({
                        'id': make_id('ice', dedup_key),
                        'name': name,
                        'category': 'dessert',
                        'area': '冰品甜点',
                        'address': '校园小卖部 / 周边',
                        'campus': 'both',
                        'price': '',
                        'recommend': desc,
                        'taste': '冰爽甜口',
                        'spicy': 'mild',
                        'reviews': [],
                        'photos': photos,
                        'source': f'xlsx:{sname}',
                    })

            elif sname == '罪恶缓解减脂区':
                for r in rows:
                    cells, photos = extract_row_photos(r)
                    plan = ' '.join(c for c in cells if c)
                    if not plan or plan in ('减脂区', '罪恶缓解减脂区'):
                        continue
                    dedup_key = f'fitness:{plan[:30]}'
                    if dedup_key in seen_keys:
                        continue
                    seen_keys.add(dedup_key)
                    items.append({
                        'id': make_id('fit', dedup_key),
                        'name': '同学实测减脂一日餐单',
                        'category': 'fitness',
                        'area': '减脂轻食',
                        'address': '食堂 / 自备',
                        'campus': 'both',
                        'price': '',
                        'recommend': plan,
                        'taste': '清淡高蛋白',
                        'spicy': 'mild',
                        'reviews': [],
                        'photos': photos,
                        'source': f'xlsx:{sname}',
                    })

    catalog = {
        'version': 1,
        'updatedAt': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'sourceNote': '合并自《洛阳让我拿拿味》同学共建表与科小喵校园食堂预置清单',
        'items': items,
    }
    return catalog, len(exported_photos), photo_bytes_total


def main():
    parser = argparse.ArgumentParser(description='Import HAUST food xlsx to JSON + compressed WebP photos')
    parser.add_argument('xlsx', help='Path to input .xlsx file')
    parser.add_argument('--json-out', default='apps/web/src/data/food-catalog.json')
    parser.add_argument('--photo-dir', default='apps/web/public/food-photos')
    parser.add_argument('--photo-url-prefix', default='./food-photos')
    args = parser.parse_args()

    catalog, photo_count, photo_bytes = parse_xlsx(args.xlsx, args.photo_dir, args.photo_url_prefix)
    os.makedirs(os.path.dirname(os.path.abspath(args.json_out)), exist_ok=True)
    with open(args.json_out, 'w', encoding='utf-8') as f:
        json.dump(catalog, f, ensure_ascii=False, indent=2)

    by_cat = {}
    for item in catalog['items']:
        by_cat[item['category']] = by_cat.get(item['category'], 0) + 1
    print(f'OK: total={len(catalog["items"])}, photos={photo_count}, photo_size={photo_bytes/1024:.1f} KB')
    print('By category:', by_cat)
    print(f'JSON written to: {args.json_out} ({os.path.getsize(args.json_out)/1024:.1f} KB)')


if __name__ == '__main__':
    main()
