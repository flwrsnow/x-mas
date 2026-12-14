# Word Tree

글자로 꾸미는 크리스마스 카드입니다.
A Christmas card you dress with words.

나무에 글자와 장식을 걸고, 짧은 편지를 남긴 뒤, 링크나 사진으로 전하세요.
Hang letters and ornaments on a tree, leave a short note, then send it as a link or an image.

**지금 바로 열기 · Open now**  
https://web-three-hazel-29.vercel.app/

계정이나 서버는 없습니다. 카드가 링크 안에 들어 있어서, 그 주소를 연 사람은 같은 나무와 같은 편지를 봅니다.
No account and no server. The card lives in the link, so whoever opens it sees the same tree and the same letter.

---

## 미리보기 · Preview

| 화면 · Screen | 설명 · Description |
| --- | --- |
| ![트리를 꾸미는 화면 · Decorating the tree](docs/preview/decorate.png) | **장식 · Decorate**<br>영어·한국어 글자와 장식을 걸고, 색·크기·움직임을 고릅니다.<br>Hang English and Korean words plus ornaments, then set color, size, and motion. |
| ![나무 위의 편지 · A letter on the tree](docs/preview/letter.png) | **편지 · Letter**<br>편지는 나무 왼쪽 위에 놓입니다. 받는 이, 한두 문장, 보내는 이를 적습니다.<br>The letter sits at the top left. Write who it is for, a short note, and who sent it. |
| ![열어 본 편지 · The letter, opened](docs/preview/letter-open.png) | **열어 보기 · Open**<br>봉투를 누르면 편지가 열립니다.<br>Tap the envelope to read the note. |
| ![트리를 돌리는 시연 · Turning the tree](docs/preview/demo.gif) | **돌리기 · Turn**<br>트리를 돌리면 글자와 장식이 나무 주위를 돕니다. 뒷면도 따로 있습니다.<br>Spin the tree. Words travel around it, and the back is its own side. |
| ![저장된 카드 · The saved card](docs/preview/card.png) | **카드 · Card**<br>이미지를 저장하면 나무, 봉투, 편지 내용이 한 장에 남습니다.<br>Saving an image keeps the tree, the envelope, and the note together. |

---

## 이렇게 만들어요 · Make a card

| 단계 · Step | 한국어 | English |
| --- | --- | --- |
| 1. 장식 · Decorate | 글자와 장식을 나무에 붙입니다. 앞면과 뒷면을 모두 쓸 수 있습니다. 글자마다 글꼴, 색, 크기, 두께, 움직임을 정하고, 나뭇잎 색도 고릅니다. | Place words and ornaments on the tree. Use the front and the back. Each word can have its own font, color, size, thickness, and motion. Pick foliage green, lime, a mix, or a color of your own. |
| 2. 편지 · Write | 왼쪽 위 봉투에 받는 이, 하고 싶은 말, 보내는 이를 남깁니다. | Leave who it is for, the note, and who sent it in the envelope at the top left. |
| 3. 전달 · Send | 링크를 복사하거나, 사진을 저장하거나, 휴대폰에서 공유합니다. 공유하기는 카드 사진을, 링크 복사는 나무를 돌려 볼 수 있는 주소를 보냅니다. | Copy a link, save a picture, or share from your phone. Native share sends the card photo; copy link sends an address where they can turn the tree. |

공유 링크를 열면 완성된 카드가 바로 보입니다.
Opening a shared link lands on the finished card.

---

## 로컬에서 실행 · Run locally

앱은 `web/` 안에 있습니다.
The app lives in `web/`.

```bash
cd web
npm install
npm run dev
```

http://localhost:5173/ 을 엽니다.
Open http://localhost:5173/.

```bash
npm run build    # 결과 · output → web/dist
npm run preview  # 빌드 확인 · serve the production build
```

---

## 공유 링크 · Share links

| | 한국어 | English |
| --- | --- | --- |
| 저장 방식 · Storage | 카드는 작은 JSON입니다. gzip으로 압축한 뒤 링크의 `?c=...`에 넣습니다. 서버로 올리지 않습니다. | A card is a small JSON payload, gzip-compressed into `?c=...`. Nothing is uploaded. |
| 열기 · Open | 페이지는 열릴 때 그 값을 읽어 나무를 다시 그립니다. 예전 `#c/...` 링크도 그대로 열립니다. | The page reads that token on load and rebuilds the tree. Older `#c/...` links still open. |
| 호스팅 · Hosting | `web/vercel.json`은 모든 경로를 `index.html`로 되돌립니다. | `web/vercel.json` rewrites every path to `index.html`. |

---

## 구성 · Stack

Vite와 TypeScript입니다. 나무는 캔버스에 그립니다. 글꼴은 Google Fonts를 씁니다.
Vite and TypeScript. The tree is drawn on a canvas. Fonts come from Google Fonts.
