export async function resize(input) {
  if (input.size > 10_000_000 || !['image/jpeg', 'image/png', 'image/webp'].includes(input.type)) {
    throw new Error('Choose a JPEG, PNG or WebP image up to 10 MB.');
  }
  const bitmap = await createImageBitmap(input);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.9));
  if (blob?.type !== 'image/webp') throw new Error('This browser cannot create WebP images. Please try another browser.');
  if (blob.size > 512 * 1024) throw new Error('The resized image exceeds 512 KB. Choose a smaller image.');
  return blob;
}
