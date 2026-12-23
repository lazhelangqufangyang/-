/**
 * 拍照估热量前的客户端压缩：最长边 1024px、JPEG。
 * 只在这一步碰用户的图片；上传后服务端不落盘，原图留在相册里。
 */
const MAX_SIDE = 1024;
const MAX_INPUT_BYTES = 12 * 1024 * 1024;
const MAX_DATA_URL = 1_500_000;

function loadImage(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('这张图打不开，换一张试试'));
        };
        img.src = url;
    });
}

function encode(img, quality) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx)
        throw new Error('这个浏览器画不了图，换一台设备试试');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
}

export async function compressMealPhoto(file) {
    if (!file)
        throw new Error('没有选照片');
    if (!/^image\//.test(file.type))
        throw new Error('只支持照片文件');
    if (file.size > MAX_INPUT_BYTES)
        throw new Error('照片太大了，换一张 12MB 以内的');
    const img = await loadImage(file);
    let dataUrl = encode(img, 0.82);
    // 大图/复杂图再降两档，保证 base64 不超过服务端 1.6MB 的限制
    for (const q of [0.7, 0.6, 0.5]) {
        if (dataUrl.length <= MAX_DATA_URL)
            break;
        dataUrl = encode(img, q);
    }
    if (dataUrl.length > MAX_DATA_URL)
        throw new Error('这张图压不小，换一张简单点的照片');
    return dataUrl;
}
