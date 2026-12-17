# Terrain PBR textures

All source textures are licensed under Creative Commons CC0 1.0 Universal (public domain).
They were downloaded at 1K resolution (1024 x 1024) and saved as JPG without resizing.

| Material | Files | Asset | Author / Source | Physical size |
|---|---|---|---|---|
| Grass | grass_color / grass_normal / grass_orm | Grass Ground (`grass_ground`) | Charlotte Baglioni, Poly Haven - https://polyhaven.com/a/grass_ground | 2.51 m |
| Dirt | dirt_color / dirt_normal / dirt_orm | Ground 048 (`Ground048`) | ambientCG - https://ambientcg.com/a/Ground048 | 1.40 m |
| Rock | rock_color / rock_normal / rock_orm | Rock 028 (`Rock028`) | ambientCG - https://ambientcg.com/a/Rock028 | not published (cliff rock); repeat set visually at 3.5 m |

File conventions:
- `*_color.jpg`: base color, sRGB, JPEG quality 90.
- `*_normal.jpg`: normal map, OpenGL convention (+Y up), linear data, JPEG quality 90.
- `*_orm.jpg`: packed linear data map, R = ambient occlusion, G = roughness. Made from the
  source AO and Roughness maps, JPEG quality 92, 4:4:4 chroma (no subsampling).
