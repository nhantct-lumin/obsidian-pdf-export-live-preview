/** An image's width divided by its height, from the image itself. 1 when it can't be read. */
export async function imageRatio(url: string): Promise<number> {
	const img = createEl('img');
	img.src = url;
	try {
		await img.decode();
	} catch {
		return 1;
	}
	return img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
}
