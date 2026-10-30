"""
generate-pwa-icons.py
Génère les icônes PWA requises depuis le logo source de l'application.
Usage : python3 scripts/generate-pwa-icons.py
Dépendance : Pillow (pip install Pillow)
"""

from PIL import Image
import os

SOURCE = 'src/assets/images/excellence_logo.png'
OUTPUT_DIR = 'public/icons'

os.makedirs(OUTPUT_DIR, exist_ok=True)


def generate_icon(source_path: str, output_path: str, size: int, padding_ratio: float) -> None:
    """
    Centre le logo sur un carré transparent et le redimensionne.
    padding_ratio : fraction de chaque côté réservée au fond (ex: 0.10 = 10% de marge)
    Pour les icônes maskable, utiliser 0.20 (safe zone spec Google/Apple).
    """
    img = Image.open(source_path).convert('RGBA')

    # Carré transparent de la taille cible
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))

    # Zone utile après padding
    available = int(size * (1 - 2 * padding_ratio))

    # Mise à l'échelle avec conservation du ratio
    img_w, img_h = img.size
    ratio = min(available / img_w, available / img_h)
    new_w = int(img_w * ratio)
    new_h = int(img_h * ratio)
    img_resized = img.resize((new_w, new_h), Image.LANCZOS)

    # Centrage sur le carré
    offset_x = (size - new_w) // 2
    offset_y = (size - new_h) // 2
    canvas.paste(img_resized, (offset_x, offset_y), img_resized)

    canvas.save(output_path, 'PNG')
    print(f'  ✓ {output_path}  ({size}×{size})')


print('Génération des icônes PWA...')
generate_icon(SOURCE, f'{OUTPUT_DIR}/icon-192.png',          192, 0.10)
generate_icon(SOURCE, f'{OUTPUT_DIR}/icon-512.png',          512, 0.10)
generate_icon(SOURCE, f'{OUTPUT_DIR}/icon-maskable-512.png', 512, 0.20)
print('Terminé. Committer les 3 fichiers dans public/icons/.')
