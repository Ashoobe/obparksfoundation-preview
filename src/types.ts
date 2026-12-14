export interface MenuItem {
  id: string;
  title: string;
  slug?: string;
  href?: string;
  children?: MenuItem[];
}

export interface LinkPreset { label: string; url: string }
export interface FileItem { name: string; url: string; size: string; type: string }

export interface Site {
  name: string;
  theme: 'parkland' | 'heritage' | 'meadow';
  donateUrl: string;
  home: {
    badge: string; title: string; text: string; ctaText: string; ctaUrl: string; image: string | null;
    featured: { slug: string; label: string; blurb: string }[];
  };
  menu: MenuItem[];
  board: string[];
  footer: {
    address: string; phone: string; hours: string; ein: string; email: string; facebook: string;
    parentName: string; parentUrl: string;
  };
  honey: { title: string; text: string; image: string | null };
  linkPresets: LinkPreset[];
  files: FileItem[];
}

export type Layout = 'header' | 'background' | 'left' | 'right' | 'none';

export interface Page {
  slug: string;
  type: 'page' | 'article';
  title: string;
  html: string;
  layout: Layout;
  image: string | null;
  /** width / height of the main picture, used so pictures are never cropped awkwardly */
  imgAspect?: number;
  /** how small preview cards show the picture: fill the frame, or show the whole picture */
  fit?: 'cover' | 'contain';
  /** which part of the picture stays visible when it is cropped, e.g. "50% 20%" keeps the upper part (faces) */
  focus?: string;
  summary?: string;
  category?: string;
  order?: number;
  published: boolean;
  special?: 'contact' | 'raw';
  updated?: string;
}
export type PageSummary = Omit<Page, 'html'>;
