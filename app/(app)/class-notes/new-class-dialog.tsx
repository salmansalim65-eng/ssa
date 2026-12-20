"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { createClass } from "@/features/class-notes/actions";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function NewClassDialog({
  courses,
  defaultCourse,
  compact,
}: {
  courses: string[];
  defaultCourse?: string;
  /** a "+" tab after the class tabs */
  compact?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [course, setCourse] = useState(defaultCourse ?? "");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(today);
  const [topics, setTopics] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await createClass({
        course,
        title,
        class_date: date,
        topics: topics.split("\n").map((t) => t.trim()).filter(Boolean),
      });
      if (r.error !== undefined) return void toast.error(r.error);
      setOpen(false);
      router.push(`/class-notes?class=${r.data.id}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {compact ? (
          <Button size="sm" variant="outline" className="mb-px shrink-0 rounded-b-none" aria-label="New class" title="New class">
            <PlusIcon />
          </Button>
        ) : (
          <Button size="sm" className="w-full">
            <PlusIcon /> New class
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>New class</DialogTitle>
            <DialogDescription>Course, title, date and the topics of the class.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="cn-course">Course</Label>
            <Input
              id="cn-course"
              list="cn-courses"
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              placeholder="Pick or type a new course"
              required
            />
            <datalist id="cn-courses">
              {courses.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cn-title">Title</Label>
            <Input id="cn-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cn-date">Date</Label>
            <Input id="cn-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cn-topics">Topics (one per line)</Label>
            <textarea
              id="cn-topics"
              value={topics}
              onChange={(e) => setTopics(e.target.value)}
              rows={4}
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm"
              placeholder={"Topic 1\nTopic 2"}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Adding…" : "Add class"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
