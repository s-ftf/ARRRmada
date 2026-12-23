// Give logos room above the name. A 2:1 banner can use the entire frame.
for (const image of document.querySelectorAll('.art img')) {
  const fit = () => {
    const ratio = image.naturalWidth / image.naturalHeight;
    image.classList.toggle('banner', Math.abs(ratio - 2) < 0.02);
  };
  if (image.complete) fit();
  image.addEventListener('load', fit);
}
