import { useCallback, useEffect, useState } from "react";
import {
    Button,
    Chip,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Stack,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    Typography,
} from "@mui/material";
import RequestAPI from "../../../../../../assets/js/requestAPI";
import DateGAP from "../../../../../../assets/core/DateGAP";

// One user's page views and clicks, newest first.
// userType: 1 = หมอ, 2 = เกษตรกร, 3 = admin (same numbers as activity_log.user_type)
export default function ActivityTimeline({ open, onClose, userType, userId, fullname, st, et }) {
    const [rows, setRows] = useState([])
    const [page, setPage] = useState(0)
    const [hasMore, setHasMore] = useState(false)
    const [loading, setLoading] = useState(false)
    const [failed, setFailed] = useState(false)

    const load = useCallback(async (pageToLoad) => {
        setLoading(true)
        setFailed(false)
        const { data, status } = await RequestAPI.post("/api/admin/activity/get", {
            user_type: userType,
            user_id: userId,
            st: new Date(st).getTime(),
            et: new Date(et).getTime(),
            page: pageToLoad,
        })
        setLoading(false)
        if (status !== 200 || !data || !Array.isArray(data.rows)) {
            setFailed(true)
            return
        }
        setRows((previous) => (pageToLoad === 0 ? data.rows : [...previous, ...data.rows]))
        setHasMore(Boolean(data.hasMore))
        setPage(pageToLoad)
    }, [userType, userId, st, et])

    useEffect(() => {
        if (!open) return
        setRows([])
        load(0)
    }, [open, load])

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
            <DialogTitle>ประวัติการใช้งานของ {fullname}</DialogTitle>
            <DialogContent dividers>
                {failed && <Typography color="error">โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง</Typography>}
                {!failed && !loading && rows.length === 0 && (
                    <Typography color="text.secondary">ยังไม่มีข้อมูลในช่วงวันที่นี้</Typography>
                )}
                {rows.length > 0 && (
                    <Table size="small" stickyHeader>
                        <TableHead>
                            <TableRow>
                                <TableCell width={170}>เวลา</TableCell>
                                <TableCell width={100}>การกระทำ</TableCell>
                                <TableCell>รายละเอียด</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {rows.map((row, index) => (
                                <TableRow key={index}>
                                    <TableCell>{new DateGAP(row.ts).format2Str("DD-MM-BBBB HH:II:SS")}</TableCell>
                                    <TableCell>
                                        <Chip
                                            size="small"
                                            variant="outlined"
                                            color={row.kind === 1 ? "primary" : "default"}
                                            label={row.kind === 1 ? "เปิดหน้า" : "คลิก"}
                                        />
                                    </TableCell>
                                    <TableCell>
                                        {row.kind === 1 ? row.page : (
                                            <>
                                                {row.label}
                                                <Typography component="span" variant="caption" color="text.secondary"> · {row.page}</Typography>
                                            </>
                                        )}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
                {loading && (
                    <Stack alignItems="center" padding={2}><CircularProgress size={24} /></Stack>
                )}
            </DialogContent>
            <DialogActions>
                {hasMore && !loading && <Button onClick={() => load(page + 1)}>โหลดเพิ่ม</Button>}
                <Button onClick={onClose}>ปิด</Button>
            </DialogActions>
        </Dialog>
    )
}
