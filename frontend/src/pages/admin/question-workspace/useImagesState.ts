import { useRef, useState } from 'react';
import { type GalleryImage } from '../../../api/importWorkspace';
import { type ImageFilter } from '../importWorkspaceDraft';
export default function useImagesState() {
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [crop, setCrop] = useState<{
    image: GalleryImage;
    target?: {
      label: string | null;
      subNumber: number | null;
      galleryId?: string;
      storedPath?: string;
      purpose?: 'explanation' | 'alternative';
    };
  } | null>(null);
  const [imagePreview, setImagePreview] = useState<GalleryImage | null>(null);
  const [imageWarnings, setImageWarnings] = useState<string[]>([]);
  const [imageFilter, setImageFilter] = useState<ImageFilter>('all');
  const [heldImages, setHeldImages] = useState<string[]>([]);
  const [imagePage, setImagePage] = useState(1);
  const revealImage = useRef<string | null>(null);
  const [hiddenImages, setHiddenImages] = useState<string[]>([]);
  const [imageView, setImageView] = useState<'visible' | 'hidden'>('visible');
  return {
    gallery,
    setGallery,
    selectedImageId,
    setSelectedImageId,
    crop,
    setCrop,
    imagePreview,
    setImagePreview,
    imageWarnings,
    setImageWarnings,
    imageFilter,
    setImageFilter,
    heldImages,
    setHeldImages,
    imagePage,
    setImagePage,
    revealImage,
    hiddenImages,
    setHiddenImages,
    imageView,
    setImageView,
  };
}
