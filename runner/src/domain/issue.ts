export interface Comment {
  author: string;
  body: string;
  createdAt: string;
}

export interface Issue {
  number: number;
  title: string;
  body: string;
  author: string;
  labels: string[];
  createdAt: string;
  comments: Comment[];
}
