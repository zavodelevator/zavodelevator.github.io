#!/usr/bin/env python3
"""Генерує блок PW_HASH для sclad_stock.js. Пароль = ДДММРР дати народження (з 1С).
Дати вводяться лише тут, локально, і в репозиторій НЕ потрапляють — у JS лише хеші.
  python3 tools/stock_users.py nadiya=DDMMYYYY viktor=DDMMYYYY andriy=DDMMYYYY
Ключі користувачів — з USERS у sclad_stock.js. Вивід вставити замість const PW_HASH = {...};"""
import hashlib, json, sys
SALT = "sklad-hzett-v2"
out = {}
for a in sys.argv[1:]:
    user, d = a.split("=")
    d = d.replace(".", "").replace("-", "").replace("/", "")
    pw = d[:4] + d[-2:]            # день, місяць, останні дві цифри року
    h = hashlib.sha256(f"{SALT}:{pw}".encode()).hexdigest()
    if h in out: sys.exit("УВАГА: однакові паролі у двох працівників — змініть один")
    out[h] = user
print("const PW_HASH = " + json.dumps(out) + ";")
