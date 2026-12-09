# Word Tree

A Christmas card you dress with words. Hang letters and ornaments on a tree, leave a note, then send the whole thing as a link or an image.
글자로 꾸미는 크리스마스 카드입니다. 나무에 글자와 장식을 걸고, 편지를 남긴 뒤, 링크나 이미지로 보냅니다.

There is no account and no server. The card is stored in the link itself, so whoever opens it sees the same tree and the same letter.

## Preview

![Decorating Word Tree · 트리를 꾸미는 화면](docs/preview/decorate.png)

Hang English and Korean words, plus ornaments, then set color, size, and motion.
영어와 한국어 글자, 장식을 걸고 색과 크기, 움직임을 고릅니다.

![A letter on the tree · 나무 위의 편지](docs/preview/letter.png)

The letter sits at the top left of the tree.
편지는 나무 왼쪽 위에 놓입니다.

![The letter, opened · 열어 본 편지](docs/preview/letter-open.png)

Open it to read who it is for, the note, and who sent it.
누르면 받는 사람, 하고 싶은 말, 보내는 사람이 보입니다.

![Turning the tree · 트리를 돌리는 시연](docs/preview/demo.gif)

Spin the tree. Words in both languages travel around it, and the back is its own side.
트리를 돌리면 영어와 한국어가 나무 주위를 돕니다. 뒷면도 따로 있습니다.

![The saved card · 저장된 카드](docs/preview/card.png)

Saving an image keeps the tree, the envelope, and the note together.
이미지를 저장하면 나무, 봉투, 편지 내용이 한 장에 남습니다.

## Make a card

1. **Decorate.** Place words and ornaments on the tree. Spin it to use the front and the back. Each word can have its own font, color, size, thickness, and motion. The foliage can be green, lime, a mix of two colors, or a color you pick.
2. **Write.** A letter sits at the top left of the tree. Open it to read who it is for, the note, and who sent it.
3. **Send.** Copy a link, save a picture, or share it from your phone. The saved picture includes the tree, the envelope, and the letter.

Opening a shared link lands on the finished card.

## Run it locally

The app lives in `web/`.

```bash
cd web
npm install
npm run dev
```

Open http://localhost:5173/.

```bash
npm run build    # output in web/dist
npm run preview  # serve the production build
```

## Share links

A card is a small JSON payload, gzip-compressed and written into the link as `?c=...`. Nothing is uploaded. The page reads that on load and rebuilds the tree. Older links that used `#c/...` still open.

`web/vercel.json` sends every path back to `index.html`, so a static host can open the app from any route.

## Stack

Vite and TypeScript. The tree is drawn on a canvas. Fonts come from Google Fonts.

---

# Word Tree

글자로 꾸미는 크리스마스 카드입니다. 나무에 글자와 장식을 걸고, 편지를 남긴 뒤, 링크나 이미지로 보냅니다.

계정이나 서버는 없습니다. 카드 내용이 링크 안에 들어 있어서, 그 링크를 열면 같은 나무와 같은 편지가 보입니다.

## 미리보기

![Word Tree를 꾸미는 화면](docs/preview/decorate.png)

글자와 장식을 걸고, 색과 크기, 움직임을 고릅니다.

![나무 위의 편지](docs/preview/letter.png)

편지는 나무 왼쪽 위에 놓입니다.

![열어 본 편지](docs/preview/letter-open.png)

누르면 받는 사람, 하고 싶은 말, 보내는 사람이 보입니다.

![트리를 돌리는 시연](docs/preview/demo.gif)

트리를 돌리면 글자와 장식이 나무 주위를 돕니다. 뒷면도 따로 있습니다.

![저장된 카드](docs/preview/card.png)

이미지를 저장하면 나무, 봉투, 편지 내용이 한 장에 남습니다.

## 카드 만들기

1. **장식.** 글자와 장식을 나무에 붙입니다. 트리를 돌려 앞면과 뒷면을 모두 쓸 수 있습니다. 글자마다 글꼴, 색, 크기, 두께, 움직임을 따로 정합니다. 나뭇잎은 초록, 연두, 두 색을 섞은 혼합, 또는 고른 색으로 바꿉니다.
2. **편지.** 편지 봉투는 나무 왼쪽 위에 있습니다. 누르면 받는 사람, 하고 싶은 말, 보내는 사람이 열립니다.
3. **전달.** 링크를 복사하거나, 사진을 저장하거나, 휴대폰에서 공유합니다. 저장한 사진에는 나무와 봉투, 편지 내용이 함께 들어갑니다.

공유 링크를 열면 완성된 카드가 바로 보입니다.

## 로컬에서 실행

앱은 `web/` 안에 있습니다.

```bash
cd web
npm install
npm run dev
```

http://localhost:5173/ 을 엽니다.

```bash
npm run build     # 결과는 web/dist
npm run preview   # 빌드 결과를 확인
```

## 공유 링크

카드는 작은 JSON입니다. gzip으로 압축한 뒤 링크의 `?c=...`에 넣습니다. 서버로 올리지 않습니다. 페이지는 열릴 때 그 값을 읽어 나무를 다시 그립니다. 예전 `#c/...` 링크도 그대로 열립니다.

`web/vercel.json`은 모든 경로를 `index.html`로 되돌립니다. 정적 호스팅에서도 어느 주소로 들어와도 앱이 열립니다.

## 구성

Vite와 TypeScript입니다. 나무는 캔버스에 그립니다. 글꼴은 Google Fonts를 씁니다.
